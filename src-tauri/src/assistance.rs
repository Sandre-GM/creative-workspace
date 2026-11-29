//! Durable, individual authorizations. This module has no IPC or native Shell adapter.
use super::*;
use rusqlite::{OptionalExtension, TransactionBehavior};
use std::os::windows::io::{FromRawHandle, OwnedHandle};
use windows_sys::Win32::{
    Foundation::{GetLastError, ERROR_ALREADY_EXISTS},
    System::Threading::CreateEventW,
};

#[derive(Clone, Debug, PartialEq)]
struct Target {
    client: i64,
    job: i64,
    revision: Option<i64>,
    folder: i64,
    checked: String,
}

#[derive(Clone, Debug, PartialEq)]
struct Authorization {
    target: Target,
    root: String,
    relative: String,
    digest: String,
    ancestors: String,
    object: String,
    admin: String,
}

impl Authorization {
    fn path(&self) -> PathBuf {
        Path::new(&self.root).join(&self.relative)
    }
}

// The model supplies a complete chain of (volume, file ID) and a complete content
// observation, or an error. None means the exact leaf is absent under that parent.
type Identity = (u32, u64);
struct Reading {
    parents: Vec<Identity>,
    leaf: Option<(Identity, String)>,
    checks: LocalChecks,
}
struct LocalChecks {
    local_fixed_ntfs: bool,
    sync_excluded: bool,
    reparse_excluded: bool,
    hardlinks_excluded: bool,
    complete_stable_scan: bool,
}
impl LocalChecks {
    fn validate(&self) -> Result<()> {
        if !self.local_fixed_ntfs || !self.sync_excluded {
            return Err("Ubicación no admitida o sin comprobar.".into());
        }
        if !self.reparse_excluded || !self.hardlinks_excluded {
            return Err("No se pudieron excluir enlaces o puntos de reanálisis.".into());
        }
        if !self.complete_stable_scan {
            return Err("Lectura incompleta o inestable.".into());
        }
        Ok(())
    }
}
fn identity_key((volume, file): Identity) -> String {
    format!("{volume:08x}:{file:016x}")
}
impl Reading {
    fn ancestors(&self, relative: &str) -> Result<String> {
        let distinct: BTreeSet<_> = self.parents.iter().copied().collect();
        if self.parents.len() != Path::new(relative).components().count()
            || distinct.len() != self.parents.len()
            || self
                .leaf
                .as_ref()
                .is_some_and(|(id, _)| distinct.contains(id))
        {
            return Err("Cadena de identidades incompleta.".into());
        }
        if self.leaf.as_ref().is_some_and(|(_, hash)| {
            hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit())
        }) {
            return Err("Huella de contenido incompleta.".into());
        }
        let ids = self
            .parents
            .iter()
            .map(|&id| format!("\"{}\"", identity_key(id)))
            .collect::<Vec<_>>();
        Ok(format!("[{}]", ids.join(",")))
    }
}

// All inputs to the simulator are local to the isolated harness. No Shell call,
// user prompt, filesystem operation or external wait occurs in select().
struct Simulator {
    readings: HashMap<PathBuf, Result<Reading>>,
    fail_selection: bool,
    requests: Vec<PathBuf>,
}
impl Simulator {
    fn inspect(&self, path: &Path) -> Result<&Reading> {
        let reading = self
            .readings
            .get(path)
            .ok_or("Ubicación sin comprobar.")?
            .as_ref()
            .map_err(Clone::clone)?;
        reading.checks.validate()?;
        Ok(reading)
    }
    fn select(&mut self, path: PathBuf) -> Result<()> {
        self.requests.push(path);
        if self.fail_selection {
            Err("El simulador rechazó la selección.".into())
        } else {
            Ok(())
        }
    }
}

fn current(db: &Connection, lab: &Lab, t: &Target, model: &Simulator) -> Result<Authorization> {
    let row = list(db, t.client)?
        .into_iter()
        .find(|row| row.id == t.folder)
        .ok_or("Carpeta ajena o desconocida.")?;
    if !row.eligible {
        return Err(row.reason);
    }
    let [claim] = &row.claims[..] else {
        return Err("Asignación ambigua.".into());
    };
    if claim.job != t.job
        || claim.revision != t.revision
        || claim.current != t.revision
        || row.checked != t.checked
    {
        return Err("Cambió el encargo, el ciclo o la observación.".into());
    }
    let previous: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM cleanup_history WHERE client_id=? AND folder_id=?
         AND result IN ('Envío a Papelera confirmado','Resultado pendiente de confirmar','Resultado ambiguo','Operación parcial'))",
        params![t.client,t.folder], |r| r.get(0)).map_err(err)?;
    if previous {
        return Err("Existe una intervención física anterior sin autorización nueva.".into());
    }

    let relative = relative(&row.path)?;
    let root = lab.arena.join(root(db, t.client)?);
    let reading = model.inspect(&root.join(&relative))?;
    let ancestors = reading.ancestors(&relative)?;
    let (object, observed) = reading
        .leaf
        .as_ref()
        .ok_or("Falta la carpeta seleccionada.")?;
    let digest: String = db
        .query_row(
            "SELECT digest FROM storage_paths WHERE client_id=? AND id=?",
            params![t.client, t.folder],
            |r| r.get(0),
        )
        .map_err(err)?;
    if observed != &digest {
        return Err("La evidencia actual difiere de la observación autorizada.".into());
    }
    // Bind the actual delivery and verification rows, even if a replacement
    // leaves the evaluator's summary and the latest verification date unchanged.
    let admin: String = db.query_row(
        "SELECT json_array(j.day,j.folder,j.production,j.retention,j.close_rule,j.lifecycle,
          (SELECT json_group_array(json_array(d.id,d.delivered_on,d.medium,d.url,d.notes,d.token,v.verified_at,v.detail)
             ORDER BY d.id) FROM deliveries d LEFT JOIN verifications v ON v.delivery_id=d.id
             WHERE d.client_id=j.client_id AND d.job_id=j.id AND d.revision_id IS ?3))
         FROM jobs j WHERE j.client_id=?1 AND j.id=?2", params![t.client,t.job,t.revision], |r| r.get(0)).map_err(err)?;
    use sha2::{Digest, Sha256};
    let admin = Sha256::digest(admin.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    Ok(Authorization {
        target: t.clone(),
        root: root.to_str().ok_or("Raíz no representable.")?.into(),
        relative,
        digest,
        ancestors,
        object: identity_key(*object),
        admin,
    })
}

fn prepare(lab: &Lab, t: &Target, model: &Simulator) -> Result<Authorization> {
    let mut db = store::connect(&lab.db)?;
    let tx = db.transaction().map_err(err)?;
    current(&tx, lab, t, model)
}

fn stored(db: &Connection, request: &str) -> Result<Option<Authorization>> {
    let sql = "SELECT client_id,job_id,revision_id,folder_id,checked,root_path,relative,
        digest,ancestors,folder_identity,admin_evidence FROM assistance_attempts WHERE request_id=?";
    db.query_row(sql, [request], |r| {
        Ok(Authorization {
            target: Target {
                client: r.get(0)?,
                job: r.get(1)?,
                revision: r.get(2)?,
                folder: r.get(3)?,
                checked: r.get(4)?,
            },
            root: r.get(5)?,
            relative: r.get(6)?,
            digest: r.get(7)?,
            ancestors: r.get(8)?,
            object: r.get(9)?,
            admin: r.get(10)?,
        })
    })
    .optional()
    .map_err(err)
}

fn event(db: &Connection, request: &str, kind: &str, detail: &str) -> Result<()> {
    db.execute(
        "INSERT INTO assistance_events(request_id,recorded_at,kind,detail) VALUES(?,?,?,?)",
        params![request, chrono::Utc::now().to_rfc3339(), kind, detail],
    )
    .map_err(err)?;
    Ok(())
}

// Existence of this Windows kernel object spans both SQLite transactions.
// A process exit closes its handle. There is no timeout that transfers ownership.
fn owner(request: &str) -> Result<OwnedHandle> {
    if request.len() != 36
        || !request.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_digit() || (b'a'..=b'f').contains(&b)
            }
        })
    {
        return Err("Identificador de asistencia inválido.".into());
    }
    let name: Vec<u16> = format!("Global\\CreativeWorkspace.Assistance.{request}\0")
        .encode_utf16()
        .collect();
    unsafe {
        let raw = CreateEventW(std::ptr::null(), 1, 0, name.as_ptr());
        if raw.is_null() {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let existing = GetLastError() == ERROR_ALREADY_EXISTS;
        let handle = OwnedHandle::from_raw_handle(raw);
        if existing {
            return Err("La ejecución propietaria sigue activa.".into());
        }
        Ok(handle)
    }
}

struct Reserved<'a> {
    _owner: OwnedHandle,
    lab: &'a Lab,
    db: Connection,
    request: String,
    authorization: Authorization,
}

fn replay(db: &Connection, request: &str, expected: &Authorization) -> Result<bool> {
    match stored(db, request)? {
        Some(old) if old == *expected => Ok(true),
        Some(_) => Err("El identificador ya autoriza un contexto distinto.".into()),
        None => Ok(false),
    }
}

// Only the call that commits this insert receives Reserved. Replays receive None.
fn reserve<'a>(
    lab: &'a Lab,
    request: &str,
    expected: &Authorization,
    model: &Simulator,
) -> Result<Option<Reserved<'a>>> {
    let mut db = store::connect(&lab.db)?;
    if replay(&db, request, expected)? {
        return Ok(None);
    }
    let guard = owner(request)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    if replay(&tx, request, expected)? {
        return Ok(None);
    }
    let a = current(&tx, lab, &expected.target, model)?;
    if a != *expected {
        return Err("La autorización cambió. Confirma la selección actual.".into());
    }
    let t = &a.target;
    let path_key = a
        .path()
        .to_str()
        .ok_or("Ruta no representable.")?
        .to_uppercase();
    let insert = "INSERT INTO assistance_attempts(request_id,client_id,job_id,revision_id,folder_id,root_path,
        relative,path_key,checked,digest,ancestors,folder_identity,admin_evidence,security,confirmed_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,json_object('adapter','simulated','fixedLocalNTFS',1,
        'syncExcluded',1,'reparseExcluded',1,'hardlinksExcluded',1,'completeStableScan',1),?)";
    tx.execute(
        insert,
        params![
            request,
            t.client,
            t.job,
            t.revision,
            t.folder,
            a.root,
            a.relative,
            path_key,
            t.checked,
            a.digest,
            a.ancestors,
            a.object,
            a.admin,
            chrono::Utc::now().to_rfc3339()
        ],
    )
    .map_err(err)?;
    event(
        &tx,
        request,
        "reserved",
        "Confirmación individual registrada; apertura de Explorer no confirmada.",
    )?;
    tx.commit().map_err(err)?;
    Ok(Some(Reserved {
        _owner: guard,
        lab,
        db,
        request: request.into(),
        authorization: a,
    }))
}

impl Reserved<'_> {
    fn dispatch(self, model: &mut Simulator) -> Result<()> {
        self.dispatch_inner(model, || {})
    }
    fn dispatch_inner(
        mut self,
        model: &mut Simulator,
        after_selection: impl FnOnce(),
    ) -> Result<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(err)?;
        let a = &self.authorization;
        if !replay(&tx, &self.request, a)? {
            return Err("Falta la reserva durable de esta ejecución.".into());
        }
        let checked = current(&tx, self.lab, &a.target, model).and_then(|now| {
            if now == *a {
                Ok(())
            } else {
                Err("Cambió la autorización.".into())
            }
        });
        if let Err(reason) = checked {
            event(&tx, &self.request, "blocked", &reason)?;
            tx.commit().map_err(err)?;
            return Err(reason);
        }
        let result = model.select(a.path());
        after_selection();
        match &result {
            Ok(()) => event(
                &tx,
                &self.request,
                "started",
                "Asistencia iniciada mediante el adaptador simulado.",
            )?,
            Err(reason) => event(&tx, &self.request, "open_error", reason)?,
        }
        tx.commit().map_err(err)?;
        result
    }
}

#[derive(Debug)]
struct Event {
    id: i64,
    kind: String,
    date: String,
    detail: String,
}

#[derive(Debug, PartialEq)]
enum Opening {
    Unconfirmed,
    StartedInSimulator,
    RejectedBySimulator,
    Blocked,
}
struct Receipt {
    opening: Opening,
    events: Vec<Event>,
}
fn receipt(db: &Connection, client: i64, job: i64, request: &str) -> Result<Receipt> {
    let events = history(db, client, job, request)?;
    let opening = events
        .iter()
        .find_map(|e| match e.kind.as_str() {
            "started" => Some(Opening::StartedInSimulator),
            "open_error" => Some(Opening::RejectedBySimulator),
            "blocked" => Some(Opening::Blocked),
            _ => None,
        })
        .unwrap_or(Opening::Unconfirmed);
    Ok(Receipt { opening, events })
}

// A confirmation retries by receipt even if a later scan changed the live row.
fn confirm(
    lab: &Lab,
    request: &str,
    authorized: &Authorization,
    model: &mut Simulator,
) -> Result<Receipt> {
    if let Some(fresh) = reserve(lab, request, authorized, model)? {
        fresh.dispatch(model)?;
    }
    receipt(
        &store::connect(&lab.db)?,
        authorized.target.client,
        authorized.target.job,
        request,
    )
}

fn pending(db: &Connection, client: i64) -> Result<Vec<String>> {
    let mut q = db
        .prepare(
            "SELECT request_id FROM assistance_attempts a WHERE client_id=? AND NOT EXISTS
        (SELECT 1 FROM assistance_events e WHERE e.request_id=a.request_id AND kind='resolved')
        ORDER BY confirmed_at,request_id",
        )
        .map_err(err)?;
    let rows = q.query_map([client], |r| r.get(0)).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn lookup(db: &Connection, client: i64, job: i64, request: &str) -> Result<Authorization> {
    stored(db, request)?
        .filter(|a| a.target.client == client && a.target.job == job)
        .ok_or_else(|| "Intento ajeno o desconocido.".into())
}

fn history(db: &Connection, client: i64, job: i64, request: &str) -> Result<Vec<Event>> {
    lookup(db, client, job, request)?;
    let mut stmt=db.prepare("SELECT id,kind,recorded_at,detail FROM assistance_events WHERE request_id=? ORDER BY id").map_err(err)?;
    let rows = stmt
        .query_map([request], |r| {
            Ok(Event {
                id: r.get(0)?,
                kind: r.get(1)?,
                date: r.get(2)?,
                detail: r.get(3)?,
            })
        })
        .map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn observe(lab: &Lab, client: i64, job: i64, request: &str, model: &Simulator) -> Result<String> {
    let _guard = owner(request)?;
    let mut db = store::connect(&lab.db)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let a = lookup(&tx, client, job, request)?;
    let events = history(&tx, client, job, request)?;
    if events.iter().any(|e| e.kind == "resolved") {
        return Err("El intento está resuelto. Consulta su historial.".into());
    }
    let observed = (|| -> Result<&Reading> {
        if lab.arena.join(root(&tx, client)?) != Path::new(&a.root) {
            return Err("Cambió la raíz del cliente.".into());
        }
        let reading = model.inspect(&a.path())?;
        if reading.ancestors(&a.relative)? != a.ancestors {
            return Err("Cambió la identidad de la raíz o del padre.".into());
        }
        Ok(reading)
    })();
    let kind = match observed {
        Ok(reading) => {
            let (kind, detail) = match &reading.leaf {
                None => ("absent", "Ruta original ausente, destino sin confirmar."),
                Some((id, hash)) if identity_key(*id) != a.object || *hash != a.digest => {
                    ("modified", "Identidad o contenido modificados.")
                }
                Some(_) if events.iter().any(|e| e.kind == "absent") => (
                    "restored",
                    "Restauración comprobada en la ubicación original.",
                ),
                Some(_) => ("intact", "Carpeta original presente e íntegra."),
            };
            let object = reading.leaf.as_ref().map(|(id, _)| identity_key(*id));
            let digest = reading.leaf.as_ref().map(|(_, hash)| hash.as_str());
            tx.execute(
                "INSERT INTO assistance_events(request_id,recorded_at,kind,detail,
                observed_ancestors,observed_object,observed_digest) VALUES(?,?,?,?,?,?,?)",
                params![
                    request,
                    chrono::Utc::now().to_rfc3339(),
                    kind,
                    detail,
                    a.ancestors,
                    object,
                    digest
                ],
            )
            .map_err(err)?;
            kind
        }
        Err(reason) => {
            event(
                &tx,
                request,
                "uncertain",
                &format!("Resultado incierto. {reason}"),
            )?;
            "uncertain"
        }
    };
    tx.commit().map_err(err)?;
    Ok(kind.into())
}

// Separate deliberate acknowledgement, tied to the last observation the caller saw.
fn acknowledge_finished(
    lab: &Lab,
    client: i64,
    job: i64,
    request: &str,
    last_seen: i64,
) -> Result<()> {
    let _guard = owner(request)?;
    let mut db = store::connect(&lab.db)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let events = history(&tx, client, job, request)?;
    let last = events.last().ok_or("Falta el historial.")?;
    if events.iter().any(|e| e.kind == "resolved")
        || last.id != last_seen
        || !matches!(
            last.kind.as_str(),
            "intact" | "restored" | "absent" | "blocked"
        )
    {
        return Err(
            "Se requiere una comprobación concluyente y confirmación individual vigente.".into(),
        );
    }
    event(
        &tx,
        request,
        "resolved",
        "El usuario dio por terminada esta intervención.",
    )?;
    tx.commit().map_err(err)
}

#[cfg(test)]
#[path = "tests_assistance.rs"]
mod tests;

//! A session owns exactly one backend-generated fixture. Its journal is never an execution capability.
use super::*;
use rusqlite::OpenFlags;
use std::sync::Mutex;
#[path = "assisted_cleanup.rs"]
mod assisted;
const HOME_DIR: &str = "CreativeWorkspace-Laboratorios-045";
const PREFIX: &str = "CW045-";

fn valid_session_name(name: &str) -> bool {
    name.strip_prefix(PREFIX).is_some_and(|suffix| {
        suffix.len() == 6 && suffix.bytes().all(|c| c.is_ascii_alphanumeric())
    })
}

/// Stable projection of the seeded business history; observation timestamps may change.
pub(super) fn business_digest(db: &Connection) -> Result<String> {
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    let version:i64=db.query_row("PRAGMA user_version",[],|r|r.get(0)).map_err(err)?;
    let legacy = [
        "SELECT json_array(id,name,root) FROM clients ORDER BY id",
        "SELECT json_array(id,client_id,day,name,folder,production,retention,priority,lifecycle,admin_notes,close_rule) FROM jobs ORDER BY id",
        "SELECT json_array(id,client_id,original,created,token) FROM scopes ORDER BY id",
        "SELECT json_array(client_id,scope_id,position,job_id,title,kind,priority) FROM scope_items ORDER BY scope_id,position",
        "SELECT json_array(id,client_id,job_id,title,created,relative_folder,scope_id,position) FROM revisions ORDER BY id",
        "SELECT json_array(client_id,job_id,source_id,kind) FROM job_relations ORDER BY job_id",
        "SELECT json_array(id,client_id,job_id,revision_id,delivered_on,medium,url,notes,token) FROM deliveries ORDER BY id",
        "SELECT json_array(delivery_id,verified_at,detail) FROM verifications ORDER BY delivery_id"
    ];
    let associations = [
        "SELECT json_array(id,client_id,job_id,scope_id,started_at,ended_at,provenance,inferred) FROM scope_memberships ORDER BY id",
        "SELECT json_array(client_id,job_id,scope_id,position,membership_id) FROM scope_item_memberships ORDER BY scope_id,position",
        "SELECT json_array(client_id,job_id,token,operation,expected,destination,opened) FROM scope_membership_requests ORDER BY client_id,token",
    ];
    for query in legacy.into_iter().chain(associations.into_iter().filter(|_|version >= 11)) {
        hash.update(query.as_bytes());
        let mut stmt=db.prepare(query).map_err(err)?;
        let rows=stmt.query_map([],|r|r.get::<_,String>(0)).map_err(err)?;
        for data in rows{let data=data.map_err(err)?;hash.update((data.len() as u64).to_le_bytes());hash.update(data.as_bytes());}
    }
    Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

pub(super) fn seed(
    lab: &Lab,
    db: &Connection,
    client: i64,
    original: i64,
    day: &str,
    payload: &[u8],
) -> Result<(u32, u64)> {
    let demo = lab.arena.join("Demo");
    let resource = demo.join("Recursos permanentes");
    fs::create_dir(&resource).map_err(err)?;
    let backup = resource.join(PIECE);
    fs::write(&backup, payload).map_err(err)?;
    fs::create_dir(demo.join("Desconocida")).map_err(err)?;
    db.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk,permanent) VALUES (?,'Recursos permanentes',?,'Disponible','',1)",params![client,chrono::Utc::now().to_rfc3339()]).map_err(err)?;
    let protected = store::insert_job(db, client, day, "Encargo protegido", true)?;
    lab.provision(protected)?;
    store::update_state(db, client, protected, "retention", "protect")?;
    let related = store::insert_job(db, client, day, "Diseño derivado", true)?;
    lab.provision(related)?;
    db.execute(
        "INSERT INTO job_relations(client_id,job_id,source_id,kind) VALUES (?,?,?,'based_on')",
        params![client, related, original],
    )
    .map_err(err)?;
    let changed = store::insert_job(db, client, day, "Material modificado", true)?;
    lab.provision(changed)?;
    store::update_state(db, client, changed, "production", "finished")?;
    store::update_state(db, client, changed, "retention", "review")?;
    db.execute("INSERT INTO deliveries(client_id,job_id,delivered_on,medium,notes,token) VALUES (?,?,?,'Entrega directa','','sin-respaldo')",params![client,changed,chrono::Local::now().date_naive().to_string()]).map_err(err)?;
    delivery::verify(
        db,
        client,
        changed,
        db.last_insert_rowid(),
        "Entrega directa sin copia de recuperación",
    )?;
    let path = lab.folders(changed)?[3].path.join("posterior.txt");
    fs::write(path, b"posterior").map_err(err)?;
    diagnostic::file_id(&backup)
}

#[derive(Default)]
pub struct Session(Mutex<Option<Fixture>>);
#[derive(Serialize)]
pub struct View {
    rows: Vec<Row>,
    message: String,
    history: Vec<String>,
    available: Option<i64>,
    total: Option<i64>,
    warning: String,
    sent: i64,
    delivery: String,
    assistance: Option<String>,
}
const UNRESOLVED: &str =
    "('Resultado pendiente de confirmar','Resultado ambiguo','Operación parcial')";
fn home() -> Result<Dir> {
    let tmp = std::env::temp_dir();
    storage_scan::safe_ancestors(&tmp, &storage_scan::SyncRoots::default())?;
    let path = tmp.join(HOME_DIR);
    match fs::create_dir(&path) {
        Ok(()) => (),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => (),
        Err(e) => return Err(err(e)),
    }
    Dir::pin_app_data(&path)
}
fn generated() -> Result<Fixture> {
    let home = home()?;
    let base = tempfile::Builder::new()
        .prefix(PREFIX)
        .tempdir_in(&home.path)
        .map_err(err)?
        .keep();
    let pin = Dir::pin_app_data(&base)?;
    let f = Fixture::new(&pin.path)?;
    initialize_manifest(&f)?;
    Ok(f)
}
fn initialize_manifest(f: &Fixture) -> Result<()> {
    let db = store::connect(&f.lab.db)?;
    db.execute_batch("CREATE TABLE lab_manifest(day TEXT NOT NULL,source TEXT NOT NULL,piece TEXT NOT NULL,sibling TEXT NOT NULL,witness TEXT NOT NULL,history_hash TEXT NOT NULL);").map_err(err)?;
    let (_, day, _, _) = store::location(&db, f.job)?;
    db.execute(
        "INSERT INTO lab_manifest VALUES (?,?,?,?,?,?)",
        params![
            day,
            format!("{:?}", f.source_id),
            format!("{:?}", f.piece_id),
            format!("{:?}", f.sibling_id),
            format!("{:?}", f.witness_id),
            f.business_history
        ],
    )
    .map_err(err)?;
    Ok(())
}

fn save_receipt(f: &Fixture, view: &View) -> Result<PathBuf> {
    use std::io::Write;
    let dir = f.lab.db.parent().ok_or("Laboratorio sin directorio.")?;
    let mut file = tempfile::Builder::new()
        .prefix("resultado-")
        .suffix(".txt")
        .tempfile_in(dir)
        .map_err(err)?;
    writeln!(file,"Creative Workspace {} · {}\n{}\nOrigen {} · Testigo {}\nHistorial administrativo inicial SHA-256 {}\nBytes lógicos enviados (histórico) {} · Liberación física sin medir",env!("CARGO_PKG_VERSION"),chrono::Utc::now(),view.message,f.source_state(),f.witness_state(),f.business_history,view.sent).map_err(err)?;
    for event in view.history.iter().rev() {
        writeln!(file, "{event}").map_err(err)?;
    }
    file.as_file().sync_all().map_err(err)?;
    Ok(file.keep().map_err(err)?.1)
}
fn snapshot(f: &Fixture, message: String) -> Result<View> {
    let db = store::connect(&f.lab.db)?;
    let mut rows = view(&f.lab, &db, f.client)?;
    let assistance = assisted::latest(&db, f)?;
    let done:bool=db.query_row(&format!("SELECT EXISTS(SELECT 1 FROM cleanup_history WHERE job_id=? AND (result IN {UNRESOLVED} OR result='Envío a Papelera confirmado'))"),[f.job],|r|r.get(0)).map_err(err)?;
    if done || !assisted::can_start(assistance.as_deref()) {
        for row in rows
            .iter_mut()
            .filter(|r| r.claims.iter().any(|c| c.job == f.job))
        {
            row.eligible = false;
            row.reason = if done {
                "Existe un intento confirmado o pendiente de resolución. Consulta el historial del laboratorio.".into()
            } else {
                "Comprueba el estado de la asistencia anterior.".into()
            };
            match assistance.as_deref() {
                Some(assisted::ABSENT) => row.state = "Ruta no encontrada".into(),
                Some(assisted::UNCERTAIN) => row.state = "Requiere revisión".into(),
                _ => {}
            }
        }
    }
    let available = rows
        .iter()
        .find(|r| !done && r.eligible && r.claims.len() == 1 && r.claims[0].job == f.job)
        .map(|r| r.id);
    let mut stmt=db.prepare("SELECT started || ' · ' || result || ' · ' || detail FROM cleanup_history ORDER BY id DESC").map_err(err)?;
    let history = stmt
        .query_map([], |r| r.get(0))
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<String>>>()
        .map_err(err)?;
    use rusqlite::OptionalExtension;
    let (total, warning) = db
        .query_row(
            "SELECT bytes,warning FROM storage_totals WHERE client_id=?",
            [f.client],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(err)?
        .unwrap_or_default();
    let sent=db.query_row("SELECT COALESCE(SUM(bytes),0) FROM cleanup_history WHERE result='Envío a Papelera confirmado'",[],|r|r.get(0)).map_err(err)?;
    Ok(View {
        rows,
        message,
        history,
        available,
        total,
        warning,
        sent,
        delivery: db.query_row("SELECT d.delivered_on || ' · ' || d.medium || ' · Verificada ' || v.verified_at || ' · ' || COALESCE(d.url,'Sin enlace') FROM deliveries d JOIN verifications v ON v.delivery_id=d.id WHERE d.job_id=? AND d.token='prueba'",[f.job],|r|r.get(0)).map_err(err)?,
        assistance,
    })
}
#[tauri::command]
pub async fn supervised_lab(
    app: tauri::AppHandle,
    action: String,
    id: Option<i64>,
    checked: Option<String>,
) -> Result<View> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Session>();
        let mut session = state
            .0
            .try_lock()
            .map_err(|_| "Otra operación de laboratorio está en curso.")?;
        if action == "start" && session.is_none() {
            *session = Some(generated()?);
        }
        let f = session
            .as_ref()
            .ok_or("Crea primero la muestra ficticia.")?;
        let message = match action.as_str() {
            "start" | "list" => String::new(),
            "scan" => {
                scan(&f.lab, f.client, &AtomicBool::new(false), |_, _, _| {})?;
                "Análisis terminado.".into()
            }
            "assist" => {
                let selected = (
                    id.ok_or("Selecciona una muestra.")?,
                    checked.as_deref().ok_or("Falta la fecha de análisis.")?,
                );
                let roots = f.checked_root()?;
                assisted::start(f, selected, &roots, assisted::show_in_explorer)?
            }
            "verify" => assisted::observe(f)?,
            _ => return Err("Acción desconocida.".into()),
        };
        let mut view = snapshot(f, message)?;
        if matches!(action.as_str(), "assist" | "verify") {
            match save_receipt(f, &view) {
                Ok(report) => view
                    .message
                    .push_str(&format!(" Informe: {}", report.display())),
                Err(reason) => view
                    .message
                    .push_str(&format!(" No se pudo guardar el informe TXT. {reason}")),
            }
        }
        Ok(view)
    })
    .await
    .map_err(err)?
}

// Read-only recovery after a process exit. Never trust a path received from the UI or journal.
fn inspect_trial(base: &Dir, name: &str) -> Result<Vec<String>> {
    let file = base.path.join("laboratorio.sqlite3");
    let _db_pin = fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .custom_flags(0x00200000)
        .open(&file)
        .map_err(err)?;
    if storage_scan::unsafe_attrs(std::os::windows::fs::MetadataExt::file_attributes(
        &_db_pin.metadata().map_err(err)?,
    )) || storage_scan::identity(&_db_pin).map_err(err)?.1 != 1
    {
        return Err("Base especial o compartida.".into());
    }
    let db = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
    db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;")
        .map_err(err)?;
    let (day, source, piece, sibling, witness): (String, String, String, String, String) = db
        .query_row(
            "SELECT day,source,piece,sibling,witness FROM lab_manifest",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .map_err(err)?;
    let original_hash: String = db
        .query_row("SELECT history_hash FROM lab_manifest", [], |r| r.get(0))
        .map_err(err)?;
    if business_digest(&db)? != original_hash {
        return Err("El historial administrativo cambió.".into());
    }
    if !date(&day) {
        return Err("Fecha de muestra inválida.".into());
    }
    let mut stmt = db.prepare("SELECT id,result FROM cleanup_history
        WHERE result IN ('Resultado pendiente de confirmar','Resultado ambiguo','Operación parcial',
                         'Envío a Papelera confirmado','Restauración comprobada','Operación fallida',
                         'Operación cancelada',?,?,?,?,?) ORDER BY id").map_err(err)?;
    let events = stmt
        .query_map(assisted::STATUSES, |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    if events.is_empty() {
        return Ok(vec![]);
    }
    let job = format!("Encargo terminado {name}");
    let payload = format!("Creative Workspace · {job}");
    let state = |v: Result<bool>| match v {
        Ok(true) => "íntegro",
        Ok(false) => "diferente",
        Err(_) => "sin confirmar",
    };
    let last_assist = events
        .iter()
        .rposition(|(_, status)| status == assisted::STARTED);
    let inspect_paths = || -> Result<_> {
        let arena = base.child("Laboratorio", false)?;
        let demo = arena.child("Demo", false)?;
        let date = demo.child(&day, false)?;
        let inspect = |dir: &str, filename: &str, folder_id: &str, file_id: &str| -> Result<bool> {
            let held = date.child(dir, false)?;
            let path = held.path.join(filename);
            let identity = diagnostic::file_id(&path)?;
            let expected_file_count = fs::read_dir(&held.path)
                .map_err(err)?
                .collect::<std::io::Result<Vec<_>>>()
                .map_err(err)?
                .len()
                == 1;
            Ok(expected_file_count
                && format!(
                    "{:?}",
                    storage_scan::identity(held.handle()).map_err(err)?.0
                ) == folder_id
                && format!("{identity:?}") == file_id
                && diagnostic::matches(&path, identity, payload.as_bytes())?)
        };
        let original = state(inspect(&job, PIECE, &source, &piece));
        let neighbor = state(inspect(
            "Encargo pendiente",
            "testigo.txt",
            &sibling,
            &witness,
        ));
        let mut observed = assisted::UNCERTAIN;
        if let Some(start) = last_assist {
            let backup_matches = || -> Result<bool> {
                let dir = demo.child("Recursos permanentes", false)?;
                let file = dir.path.join(PIECE);
                let id = diagnostic::file_id(&file)?;
                Ok(format!("{id:?}") != piece
                    && format!("{id:?}") != witness
                    && diagnostic::matches(&file, id, payload.as_bytes())?)
            };
            if neighbor == "íntegro" && matches!(backup_matches(), Ok(true)) {
                observed = match entry_exists(&date, std::ffi::OsStr::new(&job)) {
                    Ok(false) => assisted::ABSENT,
                    Ok(true) if original == "íntegro" => {
                        if events[start + 1..]
                            .iter()
                            .any(|(_, status)| status == assisted::ABSENT)
                        {
                            assisted::RESTORED
                        } else {
                            assisted::INTACT
                        }
                    }
                    _ => assisted::UNCERTAIN,
                };
            }
        }
        Ok((original, neighbor, observed))
    };
    let (original, neighbor, observed) =
        inspect_paths().unwrap_or(("sin confirmar", "sin confirmar", assisted::UNCERTAIN));
    let mut report: Vec<_> = events.into_iter().map(|(id,status)|format!("{name} · intento #{id} · {status}. Origen {original}, testigo {neighbor}. Historial administrativo íntegro. Consulta de solo lectura.")).collect();
    if last_assist.is_some() {
        report.push(format!(
            "{name} · Comprobación actual: {observed}. Consulta de solo lectura."
        ));
    }
    Ok(report)
}
#[tauri::command]
pub async fn previous_attempts() -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(||{
        let root=home()?;
        let mut results=Vec::new();
        for item in fs::read_dir(&root.path).map_err(err)?{
            let name=item.map_err(err)?.file_name();
            let Some(name)=name.to_str() else{continue};
            if !valid_session_name(name){continue}
            match root.child(name,false).and_then(|base|inspect_trial(&base,name)){
                Ok(lines)=>results.extend(lines),Err(_)=>results.push(format!("{name} · informe inaccesible o sesión en curso. Reintenta al cerrar la operación."))
            }
        }
        Ok(results)
    }).await.map_err(err)?
}

#[cfg(test)]
#[path = "tests_supervised.rs"]
mod tests;

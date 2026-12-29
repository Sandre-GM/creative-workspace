// Internal journal. G3-C must supply a validated native adapter before exposing an IPC.
#[cfg_attr(not(test), allow(dead_code))]
#[path = "assistance.rs"]
mod assistance;
#[path = "cleanup.rs"]
pub(crate) mod cleanup;
#[path = "inventory_eligibility.rs"]
mod eligibility;
#[cfg(any(test, feature = "laboratory"))]
#[path = "recycle_lab.rs"]
pub(crate) mod recycle_lab;
#[cfg(test)]
#[path = "tests_inventory.rs"]
mod tests;
use crate::{
    fsops::{self, Dir, Result},
    recovery,
    storage_scan::{self, checkpoint, Measure},
    store::{self, err},
    Lab,
};
use crate::storage_scan::Inspection;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, Manager, State};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum ScanStage {
    Preparing,
    MeasuringRoot,
    Discovering,
    MeasuringFolders,
    Updating,
    Evaluating,
    Finalizing,
}

#[derive(Serialize)]
pub struct ScanProgress {
    client: i64,
    operation: String,
    stage: ScanStage,
    count: Option<(usize, usize)>,
    activity: Option<Activity>,
}
#[derive(Clone, Serialize)]
struct Activity {
    folder: String,
    files: i64,
    logical: i64,
    read: u64,
}

#[derive(Serialize)]
pub struct ScanOutcome {
    omissions: Vec<(String, String)>,
    rows: Vec<Row>,
    checked_at: String,
    warning: String,
}
fn root(db: &Connection, client: i64) -> Result<String> {
    let root: String = db
        .query_row("SELECT root FROM clients WHERE id=?", [client], |r| {
            r.get(0)
        })
        .map_err(err)?;
    Ok(root)
}
fn date(path: &str) -> bool {
    path.len() == 8 && chrono::NaiveDate::parse_from_str(path, "%m-%d-%y").is_ok()
}
fn relative(path: &str) -> Result<String> {
    let norm = path.replace('/', "\\");
    for part in norm.split('\\') {
        fsops::component(part)?;
    }
    Ok(norm)
}
#[derive(Clone, PartialEq, Serialize)]
pub struct Claim {
    day: String,
    job: i64,
    name: String,
    revision: Option<i64>,
    link: Option<i64>,
    #[serde(skip)]
    path: String,
    #[serde(rename = "current_revision")]
    current: Option<i64>,
    #[serde(skip)]
    production: String,
    retention: String,
    #[serde(skip)]
    delivery: String,
    #[serde(skip)]
    rule: String,
    #[serde(skip)]
    unverified: bool,
    #[serde(skip)]
    verified: Option<i64>,
    #[serde(skip)]
    verification_delivery: Option<i64>,
    lifecycle: String,
}
fn claims(db: &Connection, client: i64) -> Result<Vec<Claim>> {
    let jobs = store::jobs(db, client)?;
    let mut revisions = db
        .prepare(
            "SELECT id,relative_folder FROM revisions WHERE client_id=? AND job_id=? ORDER BY id",
        )
        .map_err(err)?;
    let mut verify=db.prepare("SELECT v.verified_at,v.delivery_id FROM deliveries d LEFT JOIN verifications v ON v.delivery_id=d.id WHERE d.client_id=? AND d.job_id=? AND d.revision_id IS ? ORDER BY delivered_on DESC,d.id DESC LIMIT 1").map_err(err)?;
    let mut claims = Vec::new();
    for j in jobs {
        let original = j
            .folder
            .as_ref()
            .map(|f| {
                fsops::component(&j.day)?;
                fsops::component(f)?;
                Ok::<_, String>(format!("{}\\{}", j.day, f))
            })
            .transpose()?;
        let (verified_at, verification_delivery) = verify
            .query_map(params![client, j.id, j.current_revision], |r| {
                Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<i64>>(1)?))
            })
            .map_err(err)?
            .next()
            .transpose()
            .map_err(err)?
            .unwrap_or_default();
        let verified = verified_at
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
            .map(|t| t.timestamp_millis());
        let base = Claim {
            day: j.day,
            job: j.id,
            name: j.name,
            revision: None,
            link: j.link_id,
            path: String::new(),
            current: j.current_revision,
            production: j.production,
            retention: j.retention,
            delivery: j.delivery,
            rule: j.close_rule,
            unverified: j.unverified,
            verified,
            verification_delivery,
            lifecycle: j.lifecycle,
        };
        if let Some(path) = &original {
            claims.push(Claim {
                path: path.clone(),
                ..base.clone()
            });
        }
        for r in revisions
            .query_map(params![client, j.id], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?))
            })
            .map_err(err)?
        {
            let (id, folder) = r.map_err(err)?;
            if let Some(path) = folder.or_else(|| original.clone()) {
                claims.push(Claim {
                    path: relative(&path)?,
                    revision: Some(id),
                    ..base.clone()
                });
            }
        }
    }
    Ok(claims)
}
#[derive(PartialEq, Serialize)]
pub struct Row {
    absolute: String,
    origin: Option<String>,
    id: i64,
    path: String,
    kind: &'static str,
    checked: String,
    state: String,
    risk: String,
    bytes: Option<i64>,
    files: Option<i64>,
    measured: Option<String>,
    skipped: i64,
    protected: bool,
    retired: Option<String>,
    cleaned_at: Option<String>,
    can_authorize: bool,
    can_confirm_removal: bool,
    authorization_active: bool,
    claims: Vec<Claim>,
    eligible: bool,
    has_evidence: bool,
    reason: String,
    #[serde(skip)]
    newest: Option<i64>,
    #[serde(skip)]
    digest: Option<String>,
}
fn beneath(a: &str, b: &str) -> bool {
    a.strip_prefix(b).is_some_and(|tail| tail.starts_with('\\'))
}
fn list(db: &Connection, client: i64) -> Result<Vec<Row>> {
    list_cancellable(db, client, &AtomicBool::new(false))
}
fn list_cancellable(db: &Connection, client: i64, cancel: &AtomicBool) -> Result<Vec<Row>> {
    evaluate_rows(db, client, cancel, None)
}

fn evaluate_rows(db: &Connection, client: i64, cancel: &AtomicBool, folder: Option<i64>) -> Result<Vec<Row>> {
    checkpoint(cancel)?;
    let claims = claims(db, client)?;
    let mut stmt=db.prepare("SELECT p.id,p.relative,p.checked,p.state,p.risk,p.bytes,p.files,p.measured,p.skipped,p.permanent,p.newest,p.retired_at,p.digest,
        CASE WHEN a.availability='cleaned' THEN a.confirmed_at END
        FROM storage_paths p JOIN storage_availability a ON a.id=p.id WHERE p.client_id=? ORDER BY p.relative").map_err(err)?;
    let mut rows: Vec<_> = stmt
        .query_map([client], |r| {
            Ok(Row {
                absolute: String::new(),
                origin: None,
                id: r.get(0)?,
                path: r.get(1)?,
                kind: "Desconocida",
                checked: r.get(2)?,
                state: r.get(3)?,
                risk: r.get(4)?,
                bytes: r.get(5)?,
                files: r.get(6)?,
                measured: r.get(7)?,
                skipped: r.get(8)?,
                protected: r.get(9)?,
                newest: r.get(10)?,
                retired: r.get(11)?,
                cleaned_at: r.get(13)?,
                can_authorize: false,
                can_confirm_removal: false,
                authorization_active: false,
                claims: vec![],
                eligible: false,
                digest: r.get(12)?,
                has_evidence: false,
                reason: String::new(),
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<_>>()
        .map_err(err)?;
    let mut aliases = HashMap::new();
    for row in &rows {
        *aliases.entry(row.path.to_lowercase()).or_insert(0usize) += 1;
    }
    let protected: Vec<_> = rows
        .iter()
        .filter(|r| r.protected)
        .map(|r| r.path.to_lowercase())
        .collect();
    let owned: Vec<_> = claims.iter().map(|c| c.path.to_lowercase()).collect();
    if let Some(folder) = folder {
        rows.retain(|row| row.id == folder);
    }
    let mut authorizations = db.prepare(
        "SELECT EXISTS(SELECT 1 FROM cleanup_authorizations WHERE client_id=? AND folder_id=?
         AND job_id=? AND revision_id IS ? AND delivery_id=? AND verified_at=? AND digest=? AND invalidated_at IS NULL)"
    ).map_err(err)?;
    for row in &mut rows {
        checkpoint(cancel)?;
        row.has_evidence = row.digest.is_some();
        let p = row.path.to_lowercase();
        row.claims = claims
            .iter()
            .filter(|c| c.path.to_lowercase() == p)
            .cloned()
            .collect();
        row.origin = row
            .path
            .split('\\')
            .next()
            .filter(|p| date(p))
            .map(str::to_owned)
            .or_else(|| row.claims.first().map(|c| c.day.clone()));
        row.kind = if date(&row.path) {
            "Fecha"
        } else if row.protected {
            "Recurso permanente"
        } else if row.claims.iter().any(|c| c.revision.is_none()) {
            "Encargo"
        } else if !row.claims.is_empty() {
            "Revisión"
        } else {
            "Desconocida"
        };
        let shared = aliases[&p] > 1
            || protected
                .iter()
                .chain(owned.iter())
                .any(|q| beneath(q, &p) || beneath(&p, q));
        let inherited = protected.iter().any(|q| beneath(&p, q));
        let structural = if inherited {
            "Protección heredada de la carpeta contenedora."
        } else {
            eligibility::structural_block(row, shared)
        };
        row.can_confirm_removal = eligibility::can_confirm_removal(row, structural);
        if row.cleaned_at.is_some() {
            row.state = "Limpiada".into();
            row.risk.clear();
            row.reason = "Retirada manual confirmada. Se conserva la ruta histórica.".into();
            continue;
        }
        let reason = eligibility::evaluate(row, structural);
        if reason == eligibility::LOCAL_CHANGES && row.has_evidence {
            let claim = &row.claims[0];
            row.authorization_active = authorizations.query_row(
                params![client,row.id,claim.job,claim.revision,claim.verification_delivery,claim.verified,row.digest],
                |r| r.get(0),
            ).map_err(err)?;
            row.can_authorize = !row.authorization_active;
        }
        if row.retired.is_some() && row.state == "Ruta no encontrada" {
            row.state = "Enviada a Papelera".into();
        }
        row.eligible = reason.is_empty() || row.authorization_active;
        row.reason = if row.authorization_active {
            "Cambios locales con autorización manual vigente.".into()
        } else if row.eligible {
            "Ciclo entregado y verificado, política de revisión y medición completa.".into()
        } else {
            reason.into()
        };
    }
    Ok(rows)
}
fn discover(
    dir: &Dir,
    parent: &str,
    paths: &mut BTreeSet<String>,
    cancel: &AtomicBool,
    roots: &storage_scan::SyncRoots,
) -> Result<()> {
    for item in fs::read_dir(&dir.path).map_err(|e| e.to_string())? {
        checkpoint(cancel)?;
        let item = item.map_err(|e| e.to_string())?;
        let meta = fs::symlink_metadata(item.path()).map_err(|e| e.to_string())?;
        if !meta.is_dir() && !meta.file_type().is_symlink() {
            continue;
        }
        let name = item
            .file_name()
            .into_string()
            .map_err(|_| "Nombre de carpeta no representable.")?;
        let path = if parent.is_empty() {
            name.clone()
        } else {
            format!("{parent}\\{name}")
        };
        paths.insert(path);
        if parent.is_empty()
            && !roots.contains(&item.path())
            && date(&name)
            && !storage_scan::unsafe_attrs(std::os::windows::fs::MetadataExt::file_attributes(
                &meta,
            ))
        {
            if let Ok(child) = dir.child(&name, false) {
                discover(&child, &name, paths, cancel, roots)?;
            }
        }
    }
    Ok(())
}
fn monitored(dir: &Dir, folder: &str, cancel: &AtomicBool, roots: &storage_scan::SyncRoots,
    mode: Inspection, mut emit: impl FnMut(Activity)) -> Result<Measure> {
    let mut last = Instant::now();
    let mut activity = Activity { folder: folder.into(), files: 0, logical: 0, read: 0 };
    storage_scan::observe(dir, cancel, roots, mode, &mut |files, logical, read| {
        activity.files = activity.files.max(files);
        activity.logical = activity.logical.max(logical);
        activity.read += read as u64;
        if last.elapsed() >= Duration::from_millis(250) {
            emit(activity.clone());
            last = Instant::now();
        }
    })
}
fn observe(
    lab: &Lab,
    root: &str,
    path: &str,
    cancel: &AtomicBool,
    roots: &storage_scan::SyncRoots,
    content: bool,
) -> Result<Measure> {
    let held = inventory_pins(lab, root, path, roots)?;
    let dir = held.last().unwrap();
    if content {
        storage_scan::evidence(dir, cancel, roots)
    } else {
        storage_scan::measure(dir, cancel, roots)
    }
}
fn inventory_pins(
    lab: &Lab,
    root: &str,
    path: &str,
    roots: &storage_scan::SyncRoots,
) -> Result<Vec<Dir>> {
    let relative = relative(path)?;
    let held = recovery::pins(lab, root, Path::new(&relative))?;
    storage_scan::safe_ancestors(&held.last().unwrap().path, roots)?;
    let base = lab.client_path(root)?;
    for ancestor in held.iter().filter(|dir| dir.path.starts_with(&base)) {
        storage_scan::check_markers(&ancestor.path)?;
    }
    Ok(held)
}

/// Returns the pinned accessible prefix and whether the target exists.
/// Only a missing component below the validated root proves absence.
fn probe_inventory_path(
    lab: &Lab,
    root: &str,
    path: &str,
    roots: &storage_scan::SyncRoots,
) -> Result<(Vec<Dir>, bool)> {
    let relative = relative(path)?;
    let mut pins = lab.client_pins(root)?;
    for part in std::iter::once(None).chain(relative.split('\\').map(Some)) {
        if let Some(part) = part {
            let path = pins.last().unwrap().path.join(part);
            match Dir::open(&path, 1) {
                Ok(dir) => pins.push(dir),
                Err(err) if matches!(err.raw_os_error(), Some(2 | 3)) => {
                    let target = lab.client_path(root)?.join(&relative);
                    if storage_scan::cloud_path(&target) || roots.contains(&target) {
                        return Err("Ubicación sincronizada.".into());
                    }
                    return Ok((pins, false));
                }
                Err(err) => return Err(err.to_string()),
            }
        }
        let path = &pins.last().unwrap().path;
        storage_scan::safe_ancestors(path, roots)?;
        storage_scan::check_markers(path)?;
    }
    Ok((pins, true))
}

pub(super) fn check_original(
    lab: &Lab, client: i64, job: i64,
) -> Result<()> {
    let _guard = lab.scan.storage(client)?;
    let mut db = store::connect(&lab.db)?;
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(err)?;
    crate::delivery::require_job(&tx, client, job)?;
    let (root, day, folder, _) = store::location(&tx, job)?;
    let checked = chrono::Utc::now().to_rfc3339();
    let availability = if let Some(folder) = folder {
        let relative = relative(&format!("{day}\\{folder}"))?;
        let probe = storage_scan::SyncRoots::read()
            .and_then(|roots| probe_inventory_path(lab, &root, &relative, &roots));
        let (availability, state) = match &probe {
            Ok((_, true)) => ("available", "Requiere revisión"),
            Ok((_, false)) => ("missing", "Ruta no encontrada"),
            Err(_) => ("unknown", "Inaccesible"),
        };
        tx.execute(
            "UPDATE storage_paths SET checked=?,state=?,risk=?,digest=NULL
             WHERE client_id=? AND relative=? COLLATE NOCASE
               AND ((?='available' AND state NOT IN ('Disponible','Parcial','Requiere revisión'))
                    OR (?<>'available' AND state<>?))",
            params![checked, state, probe.as_ref().err().map_or("", String::as_str),
                client, relative, availability, availability, state],
        ).map_err(err)?;
        availability
    } else {
        "unlinked"
    };
    tx.execute(
        "UPDATE jobs SET availability=?,checked_at=? WHERE client_id=? AND id=?",
        params![availability, checked, client, job],
    ).map_err(err)?;
    tx.commit().map_err(err)
}
fn scan(
    lab: &Lab,
    client: i64,
    cancel: &AtomicBool,
    progress: impl FnMut(ScanStage, Option<(usize, usize)>, Option<Activity>),
) -> Result<ScanOutcome> {
    checkpoint(cancel)?;
    match storage_scan::SyncRoots::read() {
        Ok(roots) => scan_report_with_roots(lab, client, cancel, &roots, None, progress),
        Err(e) => scan_report_with_roots(
            lab,
            client,
            cancel,
            &storage_scan::SyncRoots::default(),
            Some(&format!(
                "No se pudieron comprobar las raíces sincronizadas. {e}"
            )),
            progress,
        ),
    }
}
#[cfg(any(test, feature = "laboratory"))]
fn scan_with_roots(
    lab: &Lab,
    client: i64,
    cancel: &AtomicBool,
    roots: &storage_scan::SyncRoots,
    uncertain: Option<&str>,
) -> Result<()> {
    scan_report_with_roots(lab, client, cancel, roots, uncertain, |_, _, _| {}).map(|_| ())
}

fn scan_report_with_roots(
    lab: &Lab,
    client: i64,
    cancel: &AtomicBool,
    roots: &storage_scan::SyncRoots,
    uncertain: Option<&str>,
    mut progress: impl FnMut(ScanStage, Option<(usize, usize)>, Option<Activity>),
) -> Result<ScanOutcome> {
    checkpoint(cancel)?;
    let mut db = store::connect(&lab.db)?;
    let root = root(&db, client)?;
    let mut paths = BTreeSet::new();
    let mut evidence_paths = BTreeSet::new();
    for c in claims(&db, client)? {
        if c.retention == "review" && c.production == "finished" && c.verified.is_some() {
            evidence_paths.insert(c.path.to_lowercase());
        }
        paths.insert(c.path);
    }
    for p in db
        .prepare("SELECT relative FROM storage_paths WHERE client_id=?")
        .map_err(err)?
        .query_map([client], |r| r.get(0))
        .map_err(err)?
    {
        paths.insert(p.map_err(err)?);
    }
    let mut omissions = Vec::new();
    let mut collect = |folder: &str, m: &Measure| {
        for (path, reason) in &m.omissions {
            if omissions.len() == 16 { break; }
            let item = (Path::new(folder).join(path).display().to_string(), reason.clone());
            if !omissions.contains(&item) { omissions.push(item); }
        }
    };
    let mut total = None;
    progress(ScanStage::MeasuringRoot, None, None);
    let discovery = (|| {
        let held = lab.client_pins(&root)?;
        let dir = held.last().ok_or("Falta la carpeta del cliente.")?;
        storage_scan::safe_ancestors(&dir.path, roots)?;
        let measured = monitored(dir, "", cancel, roots, Inspection::Metadata, |activity|
            progress(ScanStage::MeasuringRoot, None, Some(activity)))?;
        collect("", &measured);
        total = Some(measured);
        progress(ScanStage::Discovering, None, None);
        discover(dir, "", &mut paths, cancel, roots)
    })();
    checkpoint(cancel)?;
    // A missing root still yields historical rows. Incomplete discovery can never yield candidates.
    let discovery_issue = discovery.err();
    let folders = paths.len();
    progress(ScanStage::MeasuringFolders, (folders > 0).then_some((0, folders)), None);
    let mut last_update = Instant::now();
    let mut folder_issue = false;
    let mut updates = Vec::with_capacity(folders);
    for (index, p) in paths.into_iter().enumerate() {
        checkpoint(cancel)?;
        let checked = chrono::Utc::now().to_rfc3339();
        let result = (|| {
            let mut pins = lab.client_pins(&root)?;
            let client_dir = &pins.last().unwrap().path;
            storage_scan::safe_ancestors(client_dir, roots)?;
            storage_scan::check_markers(client_dir)?;
            for part in p.split('\\') {
                storage_scan::observed_component(part)?;
                let path = pins.last().unwrap().path.join(part);
                storage_scan::safe_ancestors(&path, roots)?;
                let next = Dir::pin(&path)?;
                storage_scan::check_markers(&next.path)?;
                storage_scan::confirm_location(next.handle(), &next.path)?;
                pins.push(next);
            }
            let dir = pins.last().unwrap();
            let mode = if discovery_issue.is_some() || uncertain.is_some() || !evidence_paths.contains(&p.to_lowercase()) {
                Inspection::Metadata
            } else if total.as_ref().is_some_and(|m| m.skipped > 0) {
                Inspection::ScreenThenEvidence
            } else {
                Inspection::Evidence
            };
            monitored(dir, &p, cancel, roots, mode,
                |activity| progress(ScanStage::MeasuringFolders, Some((index, folders)), Some(activity)))
        })();
        if let Ok(m) = &result { collect(&p, m); }
        checkpoint(cancel)?;
        let mut found_without_measurement = false;
        let (state, risk, m) = match result {
            Ok(mut m) if discovery_issue.is_some() => {
                m.digest = None;
                m.skipped += 1;
                (
                    "Parcial",
                    format!(
                        "Inventario incompleto: {}",
                        discovery_issue.as_deref().unwrap_or_default()
                    ),
                    Some(m),
                )
            }
            Ok(m) if m.skipped == 0 && uncertain.is_some() => (
                "Requiere revisión",
                uncertain.unwrap_or_default().into(),
                Some(m),
            ),
            Ok(m) if m.skipped == 0 => ("Disponible", String::new(), Some(m)),
            Ok(m) => ("Parcial", m.risk.clone(), Some(m)),
            Err(e) => {
                let state = match probe_inventory_path(lab, &root, &p, roots) {
                    Ok((_, false)) if uncertain.is_none() => "Ruta no encontrada",
                    Ok((_, true)) => {
                        found_without_measurement = true;
                        "Inaccesible"
                    }
                    _ => "Inaccesible",
                };
                (state, e, None)
            }
        };
        folder_issue |= matches!(state, "Parcial" | "Inaccesible" | "Requiere revisión");
        updates.push((p, checked, state, risk, m, found_without_measurement));
        let finished = index + 1;
        if finished == folders || last_update.elapsed() >= Duration::from_millis(180) {
            progress(ScanStage::MeasuringFolders, Some((finished, folders)), None);
            last_update = Instant::now();
        }
    }
    progress(ScanStage::Updating, None, None);
    checkpoint(cancel)?;
    let tx = db.transaction().map_err(err)?;
    let warning = discovery_issue
        .as_deref()
        .or(uncertain)
        .or_else(|| {
            total
                .as_ref()
                .filter(|m| m.skipped > 0)
                .map(|m| m.risk.as_str())
        })
        .or(folder_issue.then_some("Algunas carpetas quedaron inaccesibles o con medición incompleta."))
        .unwrap_or("")
        .to_owned();
    let checked_at = chrono::Utc::now().to_rfc3339();
    tx.execute(
        "INSERT OR REPLACE INTO storage_totals VALUES (?,?,?,?)",
        params![
            client,
            total.as_ref().map(|m| m.bytes),
            checked_at,
            warning
        ],
    )
    .map_err(err)?;
    for (p, time, state, risk, m, found_without_measurement) in updates {
        checkpoint(cancel)?;
        tx.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk,bytes,files,measured,newest,skipped,digest) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
 ON CONFLICT(client_id,relative) DO UPDATE SET digest=excluded.digest,checked=excluded.checked,state=excluded.state,risk=excluded.risk,bytes=COALESCE(excluded.bytes,bytes),files=COALESCE(excluded.files,files),measured=COALESCE(excluded.measured,measured),newest=COALESCE(excluded.newest,newest),skipped=CASE WHEN excluded.measured IS NULL THEN storage_paths.skipped ELSE excluded.skipped END",
 params![client,p,time,state,risk,m.as_ref().map(|m|m.bytes),m.as_ref().map(|m|m.files),m.as_ref().map(|_|&time),m.as_ref().map(|m|m.newest),m.as_ref().map_or(0,|m|m.skipped),m.as_ref().and_then(|m|m.digest.as_deref())]).map_err(err)?;
        if found_without_measurement {
            tx.execute("UPDATE manual_cleanups SET reappeared_at=? WHERE client_id=? AND reappeared_at IS NULL
                AND folder_id=(SELECT id FROM storage_paths WHERE client_id=? AND relative=? COLLATE NOCASE)",
                params![time,client,client,p]).map_err(err)?;
        }
    }
    checkpoint(cancel)?;
    progress(ScanStage::Evaluating, None, None);
    let rows = projected_paths(lab, &tx, client, cancel)?;
    progress(ScanStage::Finalizing, None, None);
    // The projection must succeed and cancellation is honored before committing.
    checkpoint(cancel)?;
    tx.commit().map_err(err)?;
    Ok(ScanOutcome { rows, checked_at, warning, omissions })
}
fn view(lab: &Lab, db: &Connection, client: i64) -> Result<Vec<Row>> {
    let tx = db.unchecked_transaction().map_err(err)?;
    let rows = rows_with_paths(lab, &tx, client)?;
    tx.commit().map_err(err)?;
    Ok(rows)
}

fn rows_with_paths(lab: &Lab, db: &Connection, client: i64) -> Result<Vec<Row>> {
    projected_paths(lab, db, client, &AtomicBool::new(false))
}
fn projected_paths(lab: &Lab, db: &Connection, client: i64, cancel: &AtomicBool) -> Result<Vec<Row>> {
    let base = lab.client_path(&root(db, client)?)?;
    let mut rows = list_cancellable(db, client, cancel)?;
    for r in &mut rows {
        r.absolute = base.join(&r.path).to_string_lossy().into_owned();
    }
    Ok(rows)
}
#[derive(Serialize)]
pub struct Assessment {
    #[serde(flatten)]
    row: Row,
    history: Vec<cleanup::Event>,
}

fn job_assessments(lab: &Lab, db: &Connection, client: i64, job: i64) -> Result<Vec<Assessment>> {
    let tx = db.unchecked_transaction().map_err(err)?;
    crate::delivery::require_job(&tx, client, job)?;
    let mut assessments = Vec::new();
    for row in rows_with_paths(lab, &tx, client)?
        .into_iter()
        .filter(|row| row.claims.iter().any(|claim| claim.job == job))
    {
        let history = cleanup::folder_history(&tx, client, job, row.id)?;
        assessments.push(Assessment { row, history });
    }
    tx.commit().map_err(err)?;
    Ok(assessments)
}

#[tauri::command]
pub async fn storage_assessment(
    lab: State<'_, Lab>,
    client: i64,
    job: i64,
) -> Result<Vec<Assessment>> {
    job_assessments(&lab, &store::connect(&lab.db)?, client, job)
}

#[tauri::command]
pub async fn storage_list(lab: State<'_, Lab>, client: i64) -> Result<Vec<Row>> {
    view(&lab, &store::connect(&lab.db)?, client)
}
#[tauri::command]
pub async fn storage_scan(
    _work: crate::update_guard::Work,
    app: tauri::AppHandle,
    client: i64,
    operation: String,
    progress: Channel<ScanProgress>,
) -> Result<ScanOutcome> {
    if operation.len() != 36 || !operation.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit()) {
        return Err("Identificador de análisis inválido.".into());
    }
    let lease = app.state::<Lab>().scan.start(client, operation.clone())?;
    tauri::async_runtime::spawn_blocking(move || {
        let report = |stage, count, activity| {
            let _ = progress.send(ScanProgress { client, operation: operation.clone(), stage, count, activity });
        };
        report(ScanStage::Preparing, None, None);
        scan(&app.state::<Lab>(), client, &lease.cancel, report)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn storage_cancel(lab: State<'_, Lab>, client: i64, operation: String) -> Result<()> {
    lab.scan.cancel(client, &operation)
}
#[tauri::command]
pub async fn storage_protect(
    _work: crate::update_guard::Work,
    lab: State<'_, Lab>,
    client: i64,
    id: i64,
    protected: bool,
) -> Result<Vec<Row>> {
    let _lease = lab.scan.storage(client)?;
    let db = store::connect(&lab.db)?;
    if db
        .execute(
            "UPDATE storage_paths SET permanent=? WHERE client_id=? AND id=?",
            params![protected, client, id],
        )
        .map_err(err)?
        != 1
    {
        return Err("Carpeta desconocida.".into());
    }
    view(&lab, &db, client)
}
pub(super) fn storage_folder_pins(lab: &Lab, client: i64, id: i64) -> Result<Vec<Dir>> {
    let db = store::connect(&lab.db)?;
    let rel: String = db
        .query_row(
            "SELECT relative FROM storage_paths WHERE client_id=? AND id=?",
            params![client, id],
            |r| r.get(0),
        )
        .map_err(err)?;
    let rel = relative(&rel)?;
    let pins = recovery::pins(lab, &root(&db, client)?, Path::new(&rel))?;
    let path = &pins.last().unwrap().path;
    storage_scan::safe_ancestors(path, &storage_scan::SyncRoots::read().unwrap_or_default())?;
    Ok(pins)
}

#[tauri::command]
pub async fn storage_open(lab: State<'_, Lab>, client: i64, id: i64) -> Result<()> {
    let pins = storage_folder_pins(&lab, client, id)?;
    open_in_explorer(&pins.last().unwrap().path)
}

fn open_in_explorer(path: &Path) -> Result<()> {
    std::process::Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Falta SystemRoot")?)
            .join("explorer.exe"),
    )
    .arg(path)
    .spawn()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn storage_children(
    app: tauri::AppHandle,
    client: i64,
    id: i64,
    parts: Vec<String>,
) -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app.state::<Lab>();
        let db = store::connect(&lab.db)?;
        let base: String = db
            .query_row(
                "SELECT relative FROM storage_paths WHERE client_id=? AND id=?",
                params![client, id],
                |r| r.get(0),
            )
            .map_err(err)?;
        if parts.len() > 64 {
            return Err("Límite de profundidad.".into());
        }
        let mut path = PathBuf::from(relative(&base)?);
        for part in parts {
            path.push(fsops::component(&part)?);
        }
        let held = recovery::pins(&lab, &root(&db, client)?, &path)?;
        let dir = &held.last().unwrap().path;
        let roots = storage_scan::SyncRoots::read()?;
        storage_scan::safe_ancestors(dir, &roots)?;
        for d in &held[1..] {
            storage_scan::check_markers(&d.path)?;
        }
        let mut names = Vec::new();
        for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let meta = fs::symlink_metadata(entry.path()).map_err(|e| e.to_string())?;
            if meta.is_dir() {
                names.push(
                    entry
                        .file_name()
                        .into_string()
                        .map_err(|_| "Nombre no legible.")?,
                );
            }
        }
        names.sort();
        Ok(names)
    })
    .await
    .map_err(|e| e.to_string())?
}

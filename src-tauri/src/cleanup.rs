use super::*;
use rusqlite::OptionalExtension;
#[derive(Serialize)]
pub struct Event {
    path: String,
    started: String,
    result: String,
    detail: String,
}
impl Event {
    fn read(r: &rusqlite::Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            path: r.get(0)?,
            started: r.get(1)?,
            result: r.get(2)?,
            detail: r.get(3)?,
        })
    }
}

pub(super) fn folder_history(
    db: &Connection,
    client: i64,
    job: i64,
    folder: i64,
) -> Result<Vec<Event>> {
    let mut stmt = db
        .prepare(
            "SELECT path,started,result,detail FROM cleanup_history
         WHERE client_id=? AND job_id=? AND folder_id=? ORDER BY id DESC LIMIT 12",
        )
        .map_err(err)?;
    let events = stmt
        .query_map(params![client, job, folder], Event::read)
        .map_err(err)?;
    events.collect::<rusqlite::Result<_>>().map_err(err)
}
#[derive(Serialize)]
pub struct Summary {
    total: Option<i64>,
    warning: String,
    sent: i64,
    history: Vec<Event>,
}
#[tauri::command]
pub async fn storage_summary(lab: State<'_, Lab>, client: i64) -> Result<Summary> {
    let db = store::connect(&lab.db)?;
    let (total, warning) = db
        .query_row(
            "SELECT bytes,warning FROM storage_totals WHERE client_id=?",
            [client],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(err)?
        .unwrap_or((None, "Pendiente de análisis completo.".into()));
    let mut stmt=db.prepare("SELECT path,started,result,detail FROM cleanup_history WHERE client_id=? ORDER BY id DESC LIMIT 100").map_err(err)?;
    let history = stmt
        .query_map([client], Event::read)
        .map_err(err)?
        .collect::<rusqlite::Result<_>>()
        .map_err(err)?;
    let sent = db.query_row("SELECT COALESCE(SUM(bytes),0) FROM cleanup_history WHERE client_id=? AND result='Envío a Papelera confirmado'",[client],|r|r.get(0)).map_err(err)?;
    Ok(Summary {
        sent,
        total,
        warning,
        history,
    })
}
pub(super) fn audit_folder(
    lab: &Lab,
    db: &Connection,
    client: i64,
    row: &Row,
    expected: &str,
    roots: &storage_scan::SyncRoots,
) -> Result<()> {
    if row.checked != expected {
        return Err("El análisis cambió. Vuelve a seleccionar la carpeta.".into());
    }
    if !row.eligible {
        return Err(row.reason.clone());
    }
    let digest: Option<String> = db
        .query_row(
            "SELECT digest FROM storage_paths WHERE client_id=? AND id=?",
            params![client, row.id],
            |r| r.get(0),
        )
        .map_err(err)?;
    let digest = digest.ok_or("Falta una huella de contenido. Repite el análisis.")?;
    let measurement = observe(
        lab,
        &root(db, client)?,
        &row.path,
        &AtomicBool::new(false),
        roots,
        true,
    )?;
    if measurement.skipped != 0 || !measurement.risk.is_empty() {
        return Err(format!("Lectura incompleta. {}", measurement.risk));
    }
    if measurement.digest.as_ref() != Some(&digest) {
        return Err("El contenido o su identidad cambió. Repite el análisis.".into());
    }
    Ok(())
}
#[derive(serde::Deserialize)]
pub struct Selection {
    id: i64,
    checked: String,
    expected: Option<ExpectedContext>,
}
#[derive(serde::Deserialize)]
struct ExpectedContext {
    job: Option<i64>,
    protected: bool,
    eligible: bool,
    claims: Vec<ExpectedClaim>,
}
#[derive(serde::Deserialize)]
struct ExpectedClaim {
    job: i64,
    revision: Option<i64>,
    current_revision: Option<i64>,
    retention: String,
    lifecycle: String,
}
impl ExpectedContext {
    fn matches(&self, row: &Row) -> bool {
        self.protected == row.protected
            && self.eligible == row.eligible
            && self.claims.len() == row.claims.len()
            && self
                .claims
                .iter()
                .zip(&row.claims)
                .all(|(expected, claim)| {
                    expected.job == claim.job
                        && expected.revision == claim.revision
                        && expected.current_revision == claim.current
                        && expected.retention == claim.retention
                        && expected.lifecycle == claim.lifecycle
                })
    }
}

fn contextual_stamp(client: i64, action: &str, request: &str, selection: &[Selection]) -> String {
    use sha2::{Digest, Sha256};
    let mut digest = Sha256::new();
    // Length-prefix each field so the request can be matched after a partial commit.
    let mut field = |value: &str| {
        digest.update((value.len() as u64).to_le_bytes());
        digest.update(value.as_bytes());
    };
    let optional_id = |id: Option<i64>| id.map(|value| value.to_string()).unwrap_or_default();
    field(&client.to_string());
    field(action);
    field(&selection.len().to_string());
    for item in selection {
        let context = item.expected.as_ref().expect("validated contextual batch");
        field(&item.id.to_string());
        field(&item.checked);
        field(&optional_id(context.job));
        field(if context.protected { "1" } else { "0" });
        field(if context.eligible { "1" } else { "0" });
        field(&context.claims.len().to_string());
        for claim in &context.claims {
            field(&claim.job.to_string());
            field(&optional_id(claim.revision));
            field(&optional_id(claim.current_revision));
            field(&claim.retention);
            field(&claim.lifecycle);
        }
    }
    let digest: String = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("context/{request}/{digest}")
}
#[derive(Serialize)]
pub struct Outcome {
    id: i64,
    status: String,
    detail: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    stale: bool,
}
fn review(
    lab: &Lab,
    client: i64,
    selection: Vec<Selection>,
    request: &str,
    action: &str,
) -> Result<Vec<Outcome>> {
    if request.len() != 36
        || !request.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit())
        || !["review", "cancel", "simulate"].contains(&action)
    {
        return Err("Solicitud inválida.".into());
    }
    if selection.is_empty() || selection.len() > 100 {
        return Err("Selecciona entre una y cien carpetas.".into());
    }
    let contextual = selection[0].expected.is_some();
    if selection
        .iter()
        .any(|item| item.expected.is_some() != contextual)
    {
        return Err("La selección mezcla solicitudes de distinto tipo.".into());
    }
    let stamp = if contextual {
        contextual_stamp(client, action, request, &selection)
    } else {
        format!("{action}/{request}")
    };
    let context_prefix = format!("context/{request}/%");
    let _guard = lab
        .scan
        .try_lock()
        .map_err(|_| "Hay otra operación en curso.")?;
    let mut db = store::connect(&lab.db)?;
    let mut seen = BTreeSet::new();
    for item in &selection {
        if !seen.insert(item.id) {
            return Err("Selección repetida.".into());
        }
        db.query_row(
            "SELECT 1 FROM storage_paths WHERE client_id=? AND id=?",
            params![client, item.id],
            |_| Ok(()),
        )
        .map_err(|_| "La selección contiene una carpeta ajena o desconocida.")?;
    }
    let mut messages = Vec::new();
    for item in selection {
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(err)?;
        let row = list(&tx, client)?
            .into_iter()
            .find(|r| r.id == item.id)
            .ok_or("La carpeta no pertenece al cliente.")?;
        let reused: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM cleanup_history
             WHERE (request_id LIKE ?1 AND request_id<>?2)
                OR (?3 AND request_id IN (?4,?5,?6)))",
                params![
                    context_prefix,
                    stamp,
                    contextual,
                    format!("review/{request}"),
                    format!("simulate/{request}"),
                    format!("cancel/{request}")
                ],
                |r| r.get(0),
            )
            .map_err(err)?;
        if reused {
            return Err("La solicitud ya se usó para otra selección o acción.".into());
        }
        if let Some(expected) = &item.expected {
            if expected
                .job
                .is_some_and(|job| !row.claims.iter().any(|claim| claim.job == job))
            {
                return Err("La carpeta no pertenece al encargo seleccionado.".into());
            }
            if item.checked != row.checked || !expected.matches(&row) {
                messages.push(Outcome {
                    id: row.id,
                    status: "Selección desactualizada".into(),
                    detail: "Actualiza la evaluación y confirma de nuevo la selección.".into(),
                    stale: true,
                });
                continue;
            }
        }
        let existing=tx.query_row("SELECT result,detail FROM cleanup_history WHERE client_id=? AND folder_id=? AND request_id=?",params![client,row.id,stamp],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(err)?;
        let (status, detail) = if let Some(old) = existing {
            old
        } else {
            let (status, detail) = match action {
                "cancel" => (
                    "Operación cancelada",
                    "El usuario canceló la revisión antes de cualquier traslado.".into(),
                ),
                "simulate" => (
                    "Simulación",
                    "Selección incluida en la vista previa.".into(),
                ),
                _ if !row.eligible && !row.risk.is_empty() => (
                    "Error de acceso o ubicación",
                    format!("{} Revisa la ubicación y analiza de nuevo.", row.risk),
                ),
                _ if !row.eligible => (
                    "Comprobación bloqueada",
                    format!(
                        "{} Revisa el encargo y actualiza el inventario.",
                        row.reason
                    ),
                ),
                _ => match storage_scan::SyncRoots::read()
                    .and_then(|roots| audit_folder(lab, &tx, client, &row, &item.checked, &roots))
                {
                    Ok(()) => (
                        "Comprobación correcta",
                        "Contenido e identidad coinciden. El traslado de encargos sigue bloqueado."
                            .into(),
                    ),
                    Err(e) if e.contains("cambió") => (
                        "Modificada desde el análisis",
                        format!("{e} Analiza de nuevo."),
                    ),
                    Err(e) => (
                        "Error de acceso o ubicación",
                        format!("{e} Revisa la disponibilidad y repite el análisis."),
                    ),
                },
            };
            let job = item
                .expected
                .as_ref()
                .and_then(|context| context.job)
                .or_else(|| row.claims.first().map(|claim| claim.job));
            tx.execute("INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail,bytes,request_id) VALUES (?,?,?,?,?,?,?,?,?)",params![client,row.id,row.path,job,chrono::Utc::now().to_rfc3339(),status,detail,row.bytes,stamp]).map_err(err)?;
            (status.to_owned(), detail)
        };
        tx.commit().map_err(err)?;
        messages.push(Outcome {
            id: item.id,
            status,
            detail,
            stale: false,
        });
    }
    Ok(messages)
}
#[tauri::command]
pub async fn cleanup_review(
    app: tauri::AppHandle,
    client: i64,
    selection: Vec<Selection>,
    request: String,
    action: String,
) -> Result<Vec<Outcome>> {
    tauri::async_runtime::spawn_blocking(move || {
        review(&app.state::<Lab>(), client, selection, &request, &action)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn open_recycle_bin() -> Result<()> {
    std::process::Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Falta SystemRoot")?)
            .join("explorer.exe"),
    )
    .arg("shell:RecycleBinFolder")
    .spawn()
    .map(|_| ())
    .map_err(|e| e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;

    fn contextual(row: &Row, job: i64) -> Selection {
        Selection {
            id: row.id,
            checked: row.checked.clone(),
            expected: Some(ExpectedContext {
                job: Some(job),
                protected: row.protected,
                eligible: row.eligible,
                claims: row
                    .claims
                    .iter()
                    .map(|claim| ExpectedClaim {
                        job: claim.job,
                        revision: claim.revision,
                        current_revision: claim.current,
                        retention: claim.retention.clone(),
                        lifecycle: claim.lifecycle.clone(),
                    })
                    .collect(),
            }),
        }
    }

    #[test]
    fn contextual_replay_binds_scope_and_recovers_partial_results() {
        let (_tmp, lab, client) = crate::tests::fixture();
        let db = store::connect(&lab.db).unwrap();
        let a = store::insert_job(&db, client, "11-20-26", "Folleto", true).unwrap();
        let b = store::insert_job(&db, client, "11-20-26", "Cartel", true).unwrap();
        for job in [a, b] {
            lab.provision(job).unwrap();
        }
        scan_with_roots(
            &lab,
            client,
            &AtomicBool::new(false),
            &storage_scan::SyncRoots::default(),
            None,
        )
        .unwrap();
        let rows = list(&db, client).unwrap();
        let first = rows
            .iter()
            .find(|row| row.claims.iter().any(|claim| claim.job == a))
            .unwrap();
        let second = rows
            .iter()
            .find(|row| row.claims.iter().any(|claim| claim.job == b))
            .unwrap();
        let selection = || vec![contextual(first, a), contextual(second, b)];
        let request = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
        let count = || {
            db.query_row("SELECT count(*) FROM cleanup_history", [], |r| {
                r.get::<_, i64>(0)
            })
            .unwrap()
        };
        assert!(review(&lab, client + 1, selection(), request, "review").is_err());
        assert!(review(&lab, client, vec![contextual(first, b)], request, "review").is_err());
        assert_eq!(
            review(
                &lab,
                client,
                vec![contextual(first, a), contextual(first, a)],
                request,
                "review"
            )
            .err()
            .as_deref(),
            Some("Selección repetida.")
        );
        assert_eq!(
            review(
                &lab,
                client,
                (0..101).map(|_| contextual(first, a)).collect(),
                request,
                "review"
            )
            .err()
            .as_deref(),
            Some("Selecciona entre una y cien carpetas.")
        );
        assert_eq!(count(), 0);

        db.execute_batch(&format!(
            "CREATE TRIGGER test_cleanup_failure BEFORE INSERT ON cleanup_history
            WHEN NEW.folder_id={} BEGIN SELECT RAISE(ABORT,'Fallo ficticio'); END;",
            second.id
        ))
        .unwrap();
        assert!(review(&lab, client, selection(), request, "simulate").is_err());
        assert_eq!(count(), 1);
        db.execute_batch("DROP TRIGGER test_cleanup_failure")
            .unwrap();
        assert!(review(&lab, client, selection(), request, "cancel").is_err());
        assert!(review(
            &lab,
            client,
            vec![contextual(first, a)],
            request,
            "simulate"
        )
        .is_err());
        assert!(review(
            &lab,
            client,
            vec![Selection {
                id: first.id,
                checked: first.checked.clone(),
                expected: None
            }],
            request,
            "simulate"
        )
        .is_err());
        assert_eq!(count(), 1);
        assert_eq!(
            review(&lab, client, selection(), request, "simulate")
                .unwrap()
                .len(),
            2
        );
        assert_eq!(count(), 2);

        store::update_state(&db, client, a, "retention", "keep").unwrap();
        crate::recovery::add(&lab, client, b, "Corrección ficticia", None).unwrap();
        let stale = review(&lab, client, selection(), request, "simulate").unwrap();
        assert!(stale.iter().all(|result| result.stale));
        assert_eq!(count(), 2);
        let current = list(&db, client).unwrap();
        let current_first = current.iter().find(|row| row.id == first.id).unwrap();
        let mut old_observation = contextual(current_first, a);
        old_observation.checked = "2020-01-01T00:00:00Z".into();
        assert!(
            review(
                &lab,
                client,
                vec![old_observation],
                "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                "review"
            )
            .unwrap()[0]
                .stale
        );
        assert_eq!(count(), 2);
    }
    #[test]
    fn total_counts_root_files_once_and_stale_contents_block() {
        let (_tmp, lab, c) = crate::tests::fixture();
        let db = store::connect(&lab.db).unwrap();
        let id = store::insert_job(&db, c, "11-20-26", "Lámina", true).unwrap();
        lab.provision(id).unwrap();
        let paths = lab.folders(id).unwrap();
        let path = paths[3].path.clone();
        let client = paths[1].path.clone();
        drop(paths);
        fs::write(path.join("muestra"), b"123").unwrap();
        fs::write(client.join("suelto"), b"12345").unwrap();
        super::super::tests::verified(&db, c, id);
        let roots = storage_scan::SyncRoots::default();
        scan_with_roots(&lab, c, &AtomicBool::new(false), &roots, None).unwrap();
        assert_eq!(
            db.query_row(
                "SELECT bytes FROM storage_totals WHERE client_id=?",
                [c],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            8
        );
        let row = list(&db, c)
            .unwrap()
            .into_iter()
            .find(|r| r.eligible)
            .unwrap();
        audit_folder(&lab, &db, c, &row, &row.checked, &roots).unwrap();
        let f = fs::OpenOptions::new()
            .write(true)
            .open(path.join("muestra"))
            .unwrap();
        let stamp = f.metadata().unwrap().modified().unwrap();
        drop(f);
        fs::write(path.join("muestra"), b"321").unwrap();
        fs::OpenOptions::new()
            .write(true)
            .open(path.join("muestra"))
            .unwrap()
            .set_modified(stamp)
            .unwrap();
        assert!(audit_folder(&lab, &db, c, &row, &row.checked, &roots).is_err());
        review(
            &lab,
            c,
            vec![Selection {
                id: row.id,
                checked: row.checked,
                expected: None,
            }],
            "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "review",
        )
        .unwrap();
        let reopened = store::connect(&lab.db).unwrap();
        let status: String = reopened
            .query_row("SELECT result FROM cleanup_history", [], |r| r.get(0))
            .unwrap();
        assert!([
            "Modificada desde el análisis",
            "Error de acceso o ubicación"
        ]
        .contains(&status.as_str()));
        assert!(path.exists());
        assert_eq!(fs::read(client.join("suelto")).unwrap(), b"12345");
    }
    #[test]
    fn review_retries_cancel_and_concurrency_never_retire_a_folder() {
        let (_tmp, lab, c) = crate::tests::fixture();
        let db = store::connect(&lab.db).unwrap();
        let job = store::insert_job(&db, c, "11-20-26", "Pendiente", true).unwrap();
        lab.provision(job).unwrap();
        scan_with_roots(
            &lab,
            c,
            &AtomicBool::new(false),
            &storage_scan::SyncRoots::default(),
            None,
        )
        .unwrap();
        let row = list(&db, c)
            .unwrap()
            .into_iter()
            .find(|r| !r.claims.is_empty())
            .unwrap();
        let run = |action| {
            review(
                &lab,
                c,
                vec![Selection {
                    id: row.id,
                    checked: row.checked.clone(),
                    expected: None,
                }],
                "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                action,
            )
        };
        let lock = lab.scan.lock().unwrap();
        assert!(run("review").is_err());
        drop(lock);
        for action in ["simulate", "review", "review", "cancel", "cancel"] {
            run(action).unwrap();
        }
        let new = store::connect(&lab.db).unwrap();
        let mut q = new
            .prepare("SELECT result FROM cleanup_history ORDER BY id")
            .unwrap();
        let events = q
            .query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap();
        assert_eq!(
            events,
            [
                "Simulación",
                "Comprobación bloqueada",
                "Operación cancelada"
            ]
        );
        assert!(lab.folders(job).is_ok());
    }
}

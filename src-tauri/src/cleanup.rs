use super::*;
use rusqlite::OptionalExtension;
#[derive(Serialize)]
pub struct Event {
    path: String,
    started: String,
    result: String,
    detail: String,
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
        .query_map([client], |r| {
            Ok(Event {
                path: r.get(0)?,
                started: r.get(1)?,
                result: r.get(2)?,
                detail: r.get(3)?,
            })
        })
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
}
#[derive(Serialize)]
pub struct Outcome {
    id: i64,
    status: String,
    detail: String,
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
        let stamp = format!("{action}/{request}");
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
            tx.execute("INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail,bytes,request_id) VALUES (?,?,?,?,?,?,?,?,?)",params![client,row.id,row.path,row.claims.first().map(|c|c.job),chrono::Utc::now().to_rfc3339(),status,detail,row.bytes,stamp]).map_err(err)?;
            (status.to_owned(), detail)
        };
        tx.commit().map_err(err)?;
        messages.push(Outcome {
            id: item.id,
            status,
            detail,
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

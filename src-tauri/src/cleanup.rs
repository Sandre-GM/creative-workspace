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
    Ok(Summary {
        total,
        warning,
        history,
    })
}
fn audit_folder(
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
    if measurement.skipped != 0 || measurement.digest.as_ref() != Some(&digest) {
        return Err("El contenido o su identidad cambió. Repite el análisis.".into());
    }
    Ok(())
}
#[derive(serde::Deserialize)]
pub struct Selection {
    id: i64,
    checked: String,
}
fn review(lab: &Lab, client: i64, selection: Vec<Selection>) -> Result<Vec<String>> {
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
        let reason = if !row.eligible {
            row.reason.clone()
        } else {
            const UNVALIDATED:&str="Contenido comprobado. Envío bloqueado hasta validar la identidad durante el traslado nativo y la Papelera en el laboratorio.";
            match storage_scan::SyncRoots::read()
                .and_then(|roots| audit_folder(lab, &tx, client, &row, &item.checked, &roots))
            {
                Ok(()) => UNVALIDATED.into(),
                Err(e) => e,
            }
        };
        tx.execute("INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail,bytes) VALUES (?,?,?,?,?,'Bloqueada',?,?)",params![client,row.id,row.path,row.claims.first().map(|c|c.job),chrono::Utc::now().to_rfc3339(),reason,row.bytes]).map_err(err)?;
        tx.commit().map_err(err)?;
        messages.push(format!("{} · {}", row.path, reason));
    }
    Ok(messages)
}
#[tauri::command]
pub async fn cleanup_review(
    app: tauri::AppHandle,
    client: i64,
    selection: Vec<Selection>,
) -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || review(&app.state::<Lab>(), client, selection))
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
        )
        .unwrap();
        let reopened = store::connect(&lab.db).unwrap();
        assert_eq!(
            reopened
                .query_row("SELECT result FROM cleanup_history", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "Bloqueada"
        );
        assert!(path.exists());
        assert_eq!(fs::read(client.join("suelto")).unwrap(), b"12345");
    }
}

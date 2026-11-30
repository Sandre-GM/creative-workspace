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

#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LocalAction {
    Open,
    Check,
}

fn local_folder(
    lab: &Lab,
    client: i64,
    selection: Selection,
    action: LocalAction,
    sync_roots: impl FnOnce() -> Result<storage_scan::SyncRoots>,
    open: impl FnOnce(&Path) -> Result<()>,
) -> Result<Outcome> {
    use rusqlite::TransactionBehavior::Immediate;

    let _guard = lab
        .scan
        .try_lock()
        .map_err(|_| "Hay otra operación en curso.")?;
    let mut db = store::connect(&lab.db)?;
    let tx = db.transaction_with_behavior(Immediate).map_err(err)?;
    let row = list(&tx, client)?
        .into_iter()
        .find(|row| row.id == selection.id)
        .ok_or("Carpeta ajena o desconocida.")?;
    let expected = selection
        .expected
        .ok_or("Falta el contexto de la revisión.")?;
    if row.checked != selection.checked
        || !expected.matches(&row)
        || expected
            .job
            .is_some_and(|job| !row.claims.iter().any(|claim| claim.job == job))
    {
        return Err("Actualiza la evaluación de la carpeta seleccionada.".into());
    }
    if !row.eligible {
        return Err(row.reason);
    }
    let client_root = root(&tx, client)?;
    let relative = relative(&row.path)?;
    let digest: Option<String> = tx
        .query_row(
            "SELECT digest FROM storage_paths WHERE client_id=? AND id=?",
            params![client, row.id],
            |r| r.get(0),
        )
        .map_err(err)?;

    let inspected = sync_roots().and_then(|roots| {
        let pins = match inventory_pins(lab, &client_root, &relative, &roots) {
            Ok(pins) => pins,
            Err(error) => {
                // A missing client root is an unavailable location. Confirm the
                // client root before classifying a missing path within it.
                let arena = Dir::pin(&lab.arena)?;
                let base = arena.child(&client_root, false)?;
                storage_scan::safe_ancestors(&base.path, &roots)?;
                storage_scan::check_markers(&base.path)?;
                let parts: Vec<_> = std::iter::once(client_root.as_str())
                    .chain(relative.split('\\'))
                    .collect();
                return if fsops::availability(&lab.arena, &parts) == "missing" {
                    Ok(None)
                } else {
                    Err(error)
                };
            }
        };
        let dir = pins.last().unwrap();
        let cancel = AtomicBool::new(false);
        let m = if digest.is_some() {
            storage_scan::evidence(dir, &cancel, &roots)
        } else {
            storage_scan::measure(dir, &cancel, &roots)
        }?;
        if m.skipped != 0 || !m.risk.is_empty() {
            return Err(m.risk);
        }
        Ok(Some((pins, m)))
    });
    let (state, status, detail) = match inspected {
        Ok(Some((_, m))) if digest.is_some() && m.digest != digest
            || row.newest.is_some_and(|newest| m.newest != newest)
            || row.bytes.is_some_and(|bytes| m.bytes != bytes)
            || row.files.is_some_and(|files| m.files != files) => (
                "Requiere revisión",
                "Carpeta modificada",
                "La evidencia local difiere del último análisis.".into(),
            ),
        Ok(Some((pins, _))) => {
            let (status, detail) = match action {
                LocalAction::Open => {
                    open(&pins.last().unwrap().path)?;
                    ("Apertura solicitada", "Revisa los archivos en Explorer.")
                }
                LocalAction::Check => ("Carpeta disponible", "Se pudo consultar la carpeta registrada."),
            };
            return Ok(Outcome { id: row.id, status: status.into(), detail: detail.into(), stale: false });
        }
        Ok(None) => (
            "Ruta no encontrada",
            "Carpeta ausente",
            "La ruta no se encontró dentro de la raíz del cliente. Se conserva su vínculo histórico.".into(),
        ),
        Err(error) => ("Inaccesible", "Estado desconocido o inaccesible", error),
    };
    tx.execute(
        "UPDATE storage_paths SET checked=?,state=?,risk=?,digest=NULL WHERE client_id=? AND id=?",
        params![
            chrono::Utc::now().to_rfc3339(),
            state,
            detail,
            client,
            row.id
        ],
    )
    .map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(Outcome {
        id: row.id,
        status: status.into(),
        detail,
        stale: true,
    })
}

#[tauri::command]
pub async fn cleanup_local_folder(
    app: tauri::AppHandle,
    client: i64,
    selection: Selection,
    action: LocalAction,
) -> Result<Outcome> {
    tauri::async_runtime::spawn_blocking(move || {
        local_folder(
            &app.state::<Lab>(),
            client,
            selection,
            action,
            storage_scan::SyncRoots::read,
            open_in_explorer,
        )
    })
    .await
    .map_err(|e| e.to_string())?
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
    fn local_cleanup_opens_only_the_current_candidate_and_preserves_history() {
        use LocalAction::{Check, Open};
        let (_tmp, lab, client) = crate::tests::fixture();
        let mut db = store::connect(&lab.db).unwrap();
        let job = crate::scopes::save(
            &mut db,
            client,
            "038795dd-0074-4d68-8a45-0bb578d34837",
            "Portada ficticia",
            &[crate::scopes::Draft {
                title: "Portada".into(),
                priority: None,
                kind: "new".into(),
                job: None,
                folder: true,
            }],
            chrono::Local::now(),
        )
        .unwrap()
        .1[0];
        lab.provision(job).unwrap();
        let path = lab.folders(job).unwrap()[3].path.clone();
        fs::create_dir(path.with_file_name("Portada copia")).unwrap();
        let piece = path.join("muestra.txt");
        fs::write(&piece, b"Muestra ficticia").unwrap();
        super::super::tests::verified(&db, client, job);
        let neighbor = store::insert_job(&db, client, "11-21-26", "Portada copia", false).unwrap();
        db.execute(
            "INSERT INTO job_relations VALUES(?,?,?,'based_on')",
            params![client, neighbor, job],
        )
        .unwrap();
        let other = store::add_client(&db, "Otro ficticio", "Otro").unwrap();
        let roots = || Ok(storage_scan::SyncRoots::default());
        let scan = || {
            scan_with_roots(
                &lab,
                client,
                &AtomicBool::new(false),
                &roots().unwrap(),
                None,
            )
            .unwrap()
        };
        let candidate = || {
            list(&db, client)
                .unwrap()
                .into_iter()
                .find(|r| r.claims.iter().any(|c| c.job == job))
                .unwrap()
        };
        scan();
        let row = candidate();
        assert!(row.eligible && row.has_evidence);
        let fail_open = |_: &Path| -> Result<()> { panic!("Apertura inesperada") };
        for (target_client, selection) in [
            (other, contextual(&row, job)),
            (client, contextual(&row, neighbor)),
            (
                client,
                Selection {
                    expected: None,
                    ..contextual(&row, job)
                },
            ),
            (
                client,
                Selection {
                    checked: "desactualizada".into(),
                    ..contextual(&row, job)
                },
            ),
        ] {
            assert!(local_folder(&lab, target_client, selection, Open, roots, fail_open).is_err());
        }
        let protect = |value: bool| {
            db.execute(
                "UPDATE storage_paths SET permanent=? WHERE client_id=? AND relative=?",
                params![
                    value,
                    client,
                    path.parent()
                        .unwrap()
                        .file_name()
                        .unwrap()
                        .to_str()
                        .unwrap()
                ],
            )
            .unwrap();
        };
        protect(true);
        assert!(!candidate().eligible);
        assert!(local_folder(&lab, client, contextual(&row, job), Open, roots, fail_open).is_err());
        protect(false);
        for job_context in [Some(job), None] {
            let mut selection = contextual(&row, job);
            selection.expected.as_mut().unwrap().job = job_context;
            let opened = local_folder(&lab, client, selection, Open, roots, |target| {
                assert_eq!(target, path);
                Ok(())
            })
            .unwrap();
            assert_eq!(opened.status, "Apertura solicitada");
        }
        let check = |row: &Row| {
            local_folder(&lab, client, contextual(row, job), Check, roots, fail_open).unwrap()
        };
        assert_eq!(check(&row).status, "Carpeta disponible");
        fs::hard_link(&piece, path.join("enlace.txt")).unwrap();
        assert_eq!(
            local_folder(&lab, client, contextual(&row, job), Open, roots, fail_open)
                .unwrap()
                .status,
            "Estado desconocido o inaccesible",
        );
        fs::remove_file(path.join("enlace.txt")).unwrap();
        // Restoring the original fixture re-establishes a verified inventory baseline.
        let refresh_verification = || {
            std::thread::sleep(std::time::Duration::from_millis(20));
            db.execute(
                "UPDATE verifications SET verified_at=?",
                [chrono::Utc::now().to_rfc3339()],
            )
            .unwrap();
        };
        refresh_verification();
        scan();
        let baseline = candidate();
        fs::write(&piece, b"Cambio ficticio").unwrap();
        assert_eq!(check(&baseline).status, "Carpeta modificada");
        assert!(!candidate().has_evidence);

        refresh_verification();
        scan();
        let baseline = candidate();
        assert!(baseline.eligible);
        let snapshot = || {
            [
                "jobs",
                "revisions",
                "deliveries",
                "verifications",
                "job_relations",
                "scopes",
                "scope_items",
                "storage_totals",
                "cleanup_history",
                "assistance_attempts",
                "assistance_events",
            ]
            .map(|table| {
                let mut stmt = db
                    .prepare(&format!("SELECT * FROM {table} ORDER BY 1"))
                    .unwrap();
                let columns = stmt.column_count();
                stmt.query_map([], |r| {
                    (0..columns)
                        .map(|i| r.get::<_, rusqlite::types::Value>(i))
                        .collect::<rusqlite::Result<Vec<_>>>()
                })
                .unwrap()
                .collect::<rusqlite::Result<Vec<_>>>()
                .unwrap()
            })
        };
        let before = snapshot();
        // An external change to the synthetic fixture. The command can only observe it.
        fs::rename(&path, path.with_file_name("Apartada")).unwrap();
        let absent = check(&baseline);
        assert_eq!(absent.status, "Carpeta ausente");
        assert!(absent.stale);
        let recorded = candidate();
        assert_eq!(recorded.path, baseline.path);
        assert_eq!(recorded.state, "Ruta no encontrada");
        assert_eq!(recorded.measured, baseline.measured);
        assert_eq!(recorded.bytes, baseline.bytes);
        assert!(recorded.retired.is_none() && !recorded.eligible && !recorded.has_evidence);
        assert_eq!(snapshot(), before);
        assert_eq!(
            crate::delivery::registered_url(&db, client, job, 1).unwrap(),
            "https://example.invalid/archivo"
        );
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            12
        );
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

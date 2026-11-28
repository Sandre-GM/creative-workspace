use super::*;

fn session(tmp: &tempfile::TempDir) -> Fixture {
    let fixture = Fixture::new(tmp.path()).unwrap();
    initialize_manifest(&fixture).unwrap();
    fixture
}

#[test]
fn assisted_selection_targets_one_sample_and_records_intact_after_cancel() {
    let tmp = tempfile::tempdir().unwrap();
    let f = session(&tmp);
    let similar = f.path.with_file_name(format!(
        "{} copia",
        f.path.file_name().unwrap().to_string_lossy()
    ));
    fs::create_dir(&similar).unwrap();
    fs::write(similar.join(PIECE), b"vecina ficticia").unwrap();
    let roots = storage_scan::SyncRoots::default();
    let row = f.scan(&roots).unwrap();
    let view = snapshot(&f, String::new()).unwrap();
    let other = view
        .rows
        .iter()
        .find(|r| r.path.ends_with("Encargo protegido"))
        .unwrap();
    assert_eq!(view.available, Some(row.id));
    assert!(
        assisted::start(&f, (other.id, &other.checked), &roots, |_| {
            panic!("Se intentó abrir una carpeta protegida");
        })
        .is_err()
    );
    assert!(assisted::start(&f, (row.id, &row.checked), &roots, |_| {
        Err("Fallo de apertura simulado".into())
    })
    .is_err());
    assert!(snapshot(&f, String::new()).unwrap().assistance.is_none());
    assisted::start(&f, (row.id, &row.checked), &roots, |path| {
        assert_eq!(path, f.path);
        assert_ne!(path, similar);
        assert!(fs::OpenOptions::new()
            .write(true)
            .open(path.join(PIECE))
            .is_err());
        Ok(())
    })
    .unwrap();
    let opened = snapshot(&f, String::new()).unwrap();
    assert_eq!(opened.assistance.as_deref(), Some(assisted::STARTED));
    assert!(opened.available.is_none());
    assert!(assisted::start(&f, (row.id, &row.checked), &roots, |_| {
        panic!("Se repitió una asistencia pendiente");
    })
    .is_err());

    // Cancel in the fictitious adapter by leaving both folders where they are.
    assert!(assisted::observe(&f).unwrap().starts_with(assisted::INTACT));
    f.contents().unwrap();
    assert_eq!(fs::read(similar.join(PIECE)).unwrap(), b"vecina ficticia");
    assert_eq!(snapshot(&f, String::new()).unwrap().available, Some(row.id));
}

#[test]
#[ignore = "Abre el Explorador con una muestra ficticia seleccionada para inspección visual"]
fn assisted_native_opens_verified_sample_in_explorer() {
    let tmp = tempfile::Builder::new().prefix(PREFIX).tempdir().unwrap();
    let f = session(&tmp);
    let similar = f.path.with_file_name(format!(
        "{} copia",
        f.path.file_name().unwrap().to_string_lossy()
    ));
    fs::create_dir(&similar).unwrap();
    let roots = f.checked_root().unwrap();
    let row = f.scan(&roots).unwrap();
    let message = assisted::start(
        &f,
        (row.id, &row.checked),
        &roots,
        assisted::show_in_explorer,
    )
    .unwrap();
    assert!(message.starts_with(assisted::STARTED));
    f.contents().unwrap();
    assert!(similar.is_dir());
    let _ = tmp.keep();
    println!("{message}");
}

#[test]
fn assisted_rejects_stale_content_and_another_directory_with_identical_bytes() {
    let tmp = tempfile::tempdir().unwrap();
    let f = session(&tmp);
    let roots = storage_scan::SyncRoots::default();
    let row = f.scan(&roots).unwrap();
    fs::write(f.path.join(PIECE), vec![b'x'; f.payload.len()]).unwrap();
    assert!(assisted::start(&f, (row.id, &row.checked), &roots, |_| {
        panic!("Se intentó abrir una muestra modificada");
    })
    .is_err());
    let parked = tmp.path().join("Muestra apartada");
    fs::rename(&f.path, &parked).unwrap();
    fs::create_dir(&f.path).unwrap();
    fs::write(f.path.join(PIECE), &f.payload).unwrap();
    let reason = assisted::start(&f, (row.id, &row.checked), &roots, |_| {
        panic!("Se intentó abrir otra identidad");
    })
    .unwrap_err();
    assert!(reason.contains("identidad"), "{reason}");
    assert!(snapshot(&f, String::new()).unwrap().history.is_empty());
    assert!(f.witness_ok().unwrap());
}

#[test]
fn assisted_observations_survive_restart_without_claiming_recycling() {
    let tmp = tempfile::Builder::new().prefix(PREFIX).tempdir().unwrap();
    let f = session(&tmp);
    let roots = storage_scan::SyncRoots::default();
    let row = f.scan(&roots).unwrap();
    assert!(assisted::observe(&f).is_err());
    assisted::start(&f, (row.id, &row.checked), &roots, |_| Ok(())).unwrap();

    // Renames in this temporary fixture simulate observations, with no Shell call.
    let parked = tmp.path().join("Muestra apartada");
    fs::rename(&f.path, &parked).unwrap();
    assert!(assisted::observe(&f).unwrap().starts_with(assisted::ABSENT));
    let absent = snapshot(&f, String::new()).unwrap();
    assert!(absent.available.is_none());
    assert_eq!(absent.sent, 0);
    fs::create_dir(&f.path).unwrap();
    fs::write(f.path.join(PIECE), &f.payload).unwrap();
    assert!(assisted::observe(&f)
        .unwrap()
        .starts_with(assisted::UNCERTAIN));
    fs::rename(&f.path, tmp.path().join("Sustituta")).unwrap();
    fs::rename(&parked, &f.path).unwrap();
    assert!(assisted::observe(&f)
        .unwrap()
        .starts_with(assisted::RESTORED));

    let db = store::connect(&f.lab.db).unwrap();
    assert_eq!(business_digest(&db).unwrap(), f.business_history);
    let view = snapshot(&f, String::new()).unwrap();
    assert_eq!((view.history.len(), view.sent), (4, 0));
    assert!(view.rows.iter().all(|row| row.retired.is_none()));
    let receipt = fs::read_to_string(save_receipt(&f, &view).unwrap()).unwrap();
    assert!(receipt.contains("Liberación física sin medir"));
    drop(db);
    drop(f);

    let child = std::process::Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "inventory::recycle_lab::supervised::tests::assisted_restart_reader",
            "--ignored",
        ])
        .env("CW046C_TEST_FIXTURE", tmp.path().file_name().unwrap())
        .output()
        .unwrap();
    assert!(
        child.status.success() && String::from_utf8_lossy(&child.stdout).contains("1 passed"),
        "stdout: {}\nstderr: {}",
        String::from_utf8_lossy(&child.stdout),
        String::from_utf8_lossy(&child.stderr)
    );
}

#[test]
#[ignore = "Proceso hijo que consulta un laboratorio ficticio iniciado por la regresión asistida"]
fn assisted_restart_reader() {
    let name = std::env::var("CW046C_TEST_FIXTURE").unwrap();
    assert!(valid_session_name(&name));
    let base = Dir::pin(&std::env::temp_dir().join(&name)).unwrap();
    let report = inspect_trial(&base, &name).unwrap();
    assert_eq!(report.len(), 5, "{report:?}");
    assert!(report.iter().any(|line| line.contains(assisted::ABSENT)));
    assert!(report.iter().any(|line| line.contains("testigo íntegro")));
    assert!(report.last().unwrap().contains(assisted::RESTORED));
    assert!(report
        .iter()
        .all(|line| !line.contains("Envío a Papelera confirmado")));
}

#[test]
fn independent_recovery_copy_and_verified_delivery_are_both_required() {
    let tmp = tempfile::tempdir().unwrap();
    let f = session(&tmp);
    let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
    let db = store::connect(&f.lab.db).unwrap();
    f.require_recovery(&db).unwrap();
    let view = snapshot(&f, String::new()).unwrap();
    assert_eq!(view.available, Some(row.id));
    assert_eq!(view.rows.iter().filter(|r| r.eligible).count(), 1);
    for name in [
        "Encargo pendiente",
        "Encargo protegido",
        "Recursos permanentes",
        "Desconocida",
        "Material modificado",
        "Diseño derivado",
    ] {
        assert!(
            view.rows
                .iter()
                .any(|r| r.path.ends_with(name) && !r.eligible),
            "{name}"
        );
    }
    let backup = f.lab.arena.join("Demo/Recursos permanentes").join(PIECE);
    let guard = f.pin_backup().unwrap();
    assert!(fs::OpenOptions::new().write(true).open(&backup).is_err());
    drop(guard);
    fs::write(&backup, b"incorrecto").unwrap();
    assert!(f.require_recovery(&db).is_err());
    fs::write(&backup, &f.payload).unwrap();
    let tx = db.unchecked_transaction().unwrap();
    tx.execute(
        "UPDATE deliveries SET token='entrega-directa' WHERE job_id=?",
        [f.job],
    )
    .unwrap();
    assert!(f.require_recovery(&tx).is_err());
    tx.rollback().unwrap();
    assert_eq!(view.sent, 0);
}

#[test]
fn interrupted_transaction_inspection_never_retries_or_reclassifies() {
    let tmp = tempfile::Builder::new().prefix(PREFIX).tempdir().unwrap();
    let f = session(&tmp);
    let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
    let mut db = store::connect(&f.lab.db).unwrap();
    let attempt = f
        .event(&db, &row, PENDING, "Simulación de interrupción")
        .unwrap();
    let tx = db.transaction().unwrap();
    f.record_result(
        &tx,
        &row,
        attempt,
        Some(0x00270008),
        false,
        &Ok("Resultado simulado sin confirmar".into()),
    )
    .unwrap();
    drop(tx); // process interruption before SQLite commit
    drop(db);
    assert!(snapshot(&f, String::new()).unwrap().available.is_none());
    let name = tmp.path().file_name().unwrap().to_str().unwrap();
    let base = Dir::pin(tmp.path()).unwrap();
    let prior = inspect_trial(&base, name).unwrap();
    assert_eq!(prior.len(), 1);
    assert!(
        prior[0].contains("Origen íntegro, testigo íntegro"),
        "{prior:?}"
    );
    fs::rename(&f.path, f.path.with_file_name("Muestra apartada")).unwrap();
    let changed = inspect_trial(&base, name).unwrap();
    assert!(changed[0].contains("Origen sin confirmar, testigo íntegro"));
    let snapshot = snapshot(&f, String::new()).unwrap();
    assert_eq!(snapshot.history.len(), 1);
    assert_eq!(snapshot.sent, 0);
    assert!(snapshot.history[0].contains(PENDING));
}

#[test]
fn scan_identity_binds_selection_and_date_parent_is_not_authorized() {
    let tmp = tempfile::tempdir().unwrap();
    let f = session(&tmp);
    let roots = storage_scan::SyncRoots::default();
    let original = f.scan(&roots).unwrap();
    let db = store::connect(&f.lab.db).unwrap();
    let updated = f.scan(&roots).unwrap();
    assert!(
        cleanup::audit_folder(&f.lab, &db, f.client, &updated, &original.checked, &roots).is_err()
    );
    let date = list(&db, f.client)
        .unwrap()
        .into_iter()
        .find(|r| r.kind == "Fecha")
        .unwrap();
    assert!(cleanup::audit_folder(&f.lab, &db, f.client, &date, &date.checked, &roots).is_err());
    f.contents().unwrap();
}

#[test]
fn simultaneous_attempts_from_independent_connections_reserve_once() {
    let tmp = tempfile::tempdir().unwrap();
    let f = session(&tmp);
    let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
    let start = std::sync::Barrier::new(2);
    std::thread::scope(|scope| {
        let reserve = || {
            let db = store::connect(&f.lab.db).unwrap();
            start.wait();
            f.begin_attempt(&db, &row)
        };
        let first = scope.spawn(reserve);
        let second = reserve();
        assert_ne!(first.join().unwrap().is_ok(), second.is_ok());
    });
    let status = snapshot(&f, String::new()).unwrap();
    assert_eq!(status.history.len(), 1);
    assert!(status.available.is_none());
    f.contents().unwrap();
}

#[test]
fn abrupt_process_exit_keeps_one_pending_attempt_and_the_witness() {
    for phase in ["before", "in_transfer", "before_commit", "writing"] {
        let tmp = tempfile::Builder::new().prefix(PREFIX).tempdir().unwrap();
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "inventory::recycle_lab::supervised::tests::interruption_worker",
                "--ignored",
            ])
            .env("CW045_CRASH_FIXTURE", tmp.path())
            .env("CW045_CRASH_PHASE", phase)
            .output()
            .unwrap();
        assert_eq!(
            child.status.code(),
            Some(73),
            "{phase}: {}",
            String::from_utf8_lossy(&child.stdout)
        );
        let base = Dir::pin_app_data(tmp.path()).unwrap();
        let name = tmp.path().file_name().unwrap().to_str().unwrap();
        let results = inspect_trial(&base, name).unwrap();
        assert_eq!(results.len(), 1);
        assert!(
            results[0].contains(PENDING) && results[0].contains("testigo íntegro"),
            "{results:?}"
        );
        assert!(results[0].contains(if phase == "before" {
            "Origen íntegro"
        } else {
            "Origen sin confirmar"
        }));
    }
}
#[test]
#[ignore = "Proceso hijo que simula una interrupción dentro de una muestra nueva"]
fn interruption_worker() {
    let path = PathBuf::from(std::env::var_os("CW045_CRASH_FIXTURE").unwrap());
    let phase = std::env::var("CW045_CRASH_PHASE").unwrap();
    assert_eq!(path.parent(), Some(std::env::temp_dir().as_path()));
    assert!(path
        .file_name()
        .unwrap()
        .to_string_lossy()
        .starts_with(PREFIX));
    assert_eq!(fs::read_dir(&path).unwrap().count(), 0);
    let f = Fixture::new(&path).unwrap();
    initialize_manifest(&f).unwrap();
    let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
    let mut db = store::connect(&f.lab.db).unwrap();
    let attempt = f.begin_attempt(&db, &row).unwrap();
    if phase == "in_transfer" {
        fs::rename(f.path.join(PIECE), f.path.with_file_name("Pieza apartada")).unwrap();
    } else if phase != "before" {
        // A fixture rename represents an uncertain physical result. No Shell call occurs.
        fs::rename(&f.path, f.path.with_file_name("Traslado simulado")).unwrap();
    }
    let tx = db.transaction().unwrap();
    if phase == "writing" {
        f.record_result(
            &tx,
            &row,
            attempt,
            Some(0),
            false,
            &Ok("Simulación previa al commit".into()),
        )
        .unwrap();
    }
    std::process::exit(73)
}

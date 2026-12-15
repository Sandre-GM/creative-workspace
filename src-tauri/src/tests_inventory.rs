use super::*;
use crate::tests::fixture;
use std::os::windows::fs::OpenOptionsExt;
// Supply a known provider configuration for the isolated TempDir.
fn fixture_scan(lab: &Lab, c: i64, cancel: &AtomicBool) -> Result<()> {
    scan_with_roots(lab, c, cancel, &storage_scan::SyncRoots::default(), None)
}
fn job(lab: &Lab, c: i64, title: &str, n: usize) -> (i64, PathBuf) {
    let db = store::connect(&lab.db).unwrap();
    let id = store::insert_job(&db, c, "11-20-26", title, true).unwrap();
    lab.provision(id).unwrap();
    let path = lab.folders(id).unwrap()[3].path.clone();
    fs::write(path.join("pieza.bin"), vec![7; n]).unwrap();
    (id, path)
}
pub(super) fn verified(db: &Connection, c: i64, j: i64) {
    store::update_state(db, c, j, "production", "finished").unwrap();
    store::update_state(db, c, j, "retention", "review").unwrap();
    db.execute("INSERT INTO deliveries(client_id,job_id,delivered_on,medium,notes,token,url) VALUES (?,?,'2026-01-01','Entrega directa','','demo','https://example.invalid/archivo')",params![c,j]).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(20));
    crate::delivery::verify(db, c, j, db.last_insert_rowid(), "Ficticio").unwrap();
}
#[test]
fn scan_reports_real_counts_and_rolls_back_at_cancellation_boundaries() {
    use std::sync::atomic::Ordering;
    let (_temp, lab, client) = fixture();
    let (id, path) = job(&lab, client, "Muestra", 24);
    let db = store::connect(&lab.db).unwrap();
    verified(&db, client, id);
    let roots = storage_scan::SyncRoots::default();
    let snapshot = || db.query_row(
        "SELECT bytes,checked,warning FROM storage_totals WHERE client_id=?",
        [client],
        |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?)),
    ).unwrap();
    let row = || list(&db, client).unwrap().into_iter().find(|row| row.kind == "Encargo").unwrap();
    fixture_scan(&lab, client, &AtomicBool::new(false)).unwrap();
    let before = snapshot();
    assert!(row().eligible);
    fs::write(path.join("pieza.bin"), vec![1; 83]).unwrap();
    for stop in [
        ScanStage::MeasuringRoot, ScanStage::Discovering, ScanStage::MeasuringFolders,
        ScanStage::Updating, ScanStage::Evaluating, ScanStage::Finalizing,
    ] {
        let cancelled = AtomicBool::new(false);
        let outcome = scan_report_with_roots(&lab, client, &cancelled, &roots, None, |stage, _, _| {
            if stage == stop { cancelled.store(true, Ordering::Release); }
        });
        assert!(outcome.err().unwrap().contains("Análisis cancelado"), "{stop:?}");
        assert_eq!(snapshot(), before);
        assert_eq!(row().bytes, Some(24));
    }
    let mut events = Vec::new();
    let report = scan_report_with_roots(&lab, client, &AtomicBool::new(false), &roots, None, |stage, count, activity| {
        if activity.is_some() { return; }
        events.push((stage, count));
    }).unwrap();
    let count = report.rows.len();
    assert!(count >= 2);
    let required: Vec<_> = events.into_iter().filter(|(_, count_event)| {
        count_event.is_none_or(|(done, all)| done == 0 || done == all)
    }).collect();
    assert_eq!(required, vec![
        (ScanStage::MeasuringRoot, None),
        (ScanStage::Discovering, None),
        (ScanStage::MeasuringFolders, Some((0, count))),
        (ScanStage::MeasuringFolders, Some((count, count))),
        (ScanStage::Updating, None),
        (ScanStage::Evaluating, None),
        (ScanStage::Finalizing, None),
    ]);
    assert_eq!(snapshot().0, 83);
    assert_eq!(report.checked_at, snapshot().1);
    assert!(report.warning.is_empty());
    assert!(!row().eligible);
}

#[test]
fn scan_keeps_previous_snapshot_on_write_error_and_distinguishes_partial_results() {
    let (_temp, lab, client) = fixture();
    let (id, path) = job(&lab, client, "Muestra", 5);
    let db = store::connect(&lab.db).unwrap();
    verified(&db, client, id);
    fixture_scan(&lab, client, &AtomicBool::new(false)).unwrap();
    let totals = || db.query_row("SELECT bytes,checked FROM storage_totals WHERE client_id=?", [client],
        |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))).unwrap();
    let before = totals();
    fs::write(path.join("pieza.bin"), b"medicion anterior protegida").unwrap();
    db.execute_batch("CREATE TRIGGER test_refuse_observation BEFORE UPDATE ON storage_paths
        BEGIN SELECT RAISE(ABORT,'Fallo ficticio de escritura'); END;").unwrap();
    assert!(fixture_scan(&lab, client, &AtomicBool::new(false)).is_err());
    assert_eq!(totals(), before);
    db.execute_batch("DROP TRIGGER test_refuse_observation;").unwrap();
    let report = scan_report_with_roots(
        &lab, client, &AtomicBool::new(false), &storage_scan::SyncRoots::default(),
        Some("Catálogo ficticio sin verificar."), |_, _, _| {},
    ).unwrap();
    assert_eq!(report.warning, "Catálogo ficticio sin verificar.");
    assert!(report.rows.iter().all(|row| !row.eligible && !row.has_evidence));
    assert_eq!(report.checked_at, totals().1);
}

#[test]
fn mixed_day_candidates_are_individual_and_current() {
    let (_temp, lab, c) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let (a, _) = job(&lab, c, "Folleto", 24);
    let (b, _) = job(&lab, c, "Portada", 45);
    let (_, p) = job(&lab, c, "Pendiente", 9);
    fs::create_dir(p.parent().unwrap().join("Sin registro")).unwrap();
    verified(&db, c, a);
    verified(&db, c, b);
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    let rows = list(&db, c).unwrap();
    assert_eq!(
        rows.iter()
            .filter(|r| r.eligible)
            .map(|r| r.bytes.unwrap())
            .sum::<i64>(),
        69
    );
    assert!(!rows.iter().find(|r| r.kind == "Fecha").unwrap().eligible);
    assert!(
        !rows
            .iter()
            .find(|r| r.kind == "Desconocida")
            .unwrap()
            .eligible
    );
    db.execute(
        "UPDATE storage_paths SET permanent=1 WHERE relative LIKE '%Portada'",
        [],
    )
    .unwrap();
    assert_eq!(
        list(&db, c).unwrap().iter().filter(|r| r.eligible).count(),
        1
    );
    db.execute(
        "INSERT INTO revisions(client_id,job_id,title,created) VALUES (?,?,'Ajuste','2026-01-02')",
        params![c, a],
    )
    .unwrap();
    store::update_state(&db, c, a, "production", "finished").unwrap();
    let rows = list(&db, c).unwrap();
    let revised = rows.iter().find(|r| r.path.ends_with("Folleto")).unwrap();
    assert!(!revised.eligible);
    assert!(revised.reason.contains("entrega"));
    assert_eq!(revised.claims.len(), 2);
    assert!(revised.claims[0].link.is_some());
    assert_eq!(fs::read(p.join("pieza.bin")).unwrap(), vec![7; 9]);
}
#[test]
fn missing_measurement_and_cancel_survive_reopen() {
    let (_temp, lab, c) = fixture();
    let (_, p) = job(&lab, c, "Atlas", 1234);
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    let get = || {
        list(&store::connect(&lab.db).unwrap(), c)
            .unwrap()
            .into_iter()
            .find(|r| r.path.ends_with("Atlas"))
            .unwrap()
    };
    let prior = get();
    fs::rename(&p, p.with_file_name("renombrada")).unwrap(); // Only an external change inside TempDir.
    assert!(fixture_scan(&lab, c, &AtomicBool::new(true)).is_err());
    assert_eq!(get().checked, prior.checked);
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    let absent = get();
    assert_eq!(absent.measured, prior.measured);
    assert_eq!(absent.bytes, Some(1234));
    assert_eq!(absent.state, "Ruta no encontrada");
    assert!(absent.retired.is_none());
    assert!(!absent.eligible);
}
#[test]
fn locks_shared_files_and_sync_markers_block() {
    let (_temp, lab, c) = fixture();
    let (j, p) = job(&lab, c, "Atlas", 8);
    let db = store::connect(&lab.db).unwrap();
    verified(&db, c, j);
    let path = p.join("pieza.bin");
    let locked = fs::OpenOptions::new()
        .write(true)
        .share_mode(0)
        .open(&path)
        .unwrap();
    let check = || {
        fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
        list(&db, c)
            .unwrap()
            .into_iter()
            .find(|r| r.path.ends_with("Atlas"))
            .unwrap()
    };
    assert_eq!(check().state, "Parcial");
    drop(locked);
    fs::hard_link(&path, p.join("otra")).unwrap();
    let row = check();
    assert!(!row.eligible);
    assert_eq!(row.skipped, 2);
    fs::create_dir(p.join("Dropbox")).unwrap();
    assert!(check().skipped >= 3);
    for attr in [0x400, 0x1000, 0x400000] {
        assert!(storage_scan::unsafe_attrs(attr))
    }
    for name in [r"..\vecino", r"C:\carpeta", r"\", r"p\..\x", ""] {
        assert!(relative(name).is_err())
    }
}
#[test]
fn changed_since_verification_and_shared_paths_block() {
    let (_temp, lab, c) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let (a, p) = job(&lab, c, "Primero", 2);
    let (b, _) = job(&lab, c, "Segundo", 4);
    verified(&db, c, a);
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    db.execute(
        "UPDATE verifications SET verified_at='2000-01-01T00:00:00Z'",
        [],
    )
    .unwrap();
    let get = || {
        list(&db, c)
            .unwrap()
            .into_iter()
            .find(|r| r.path.ends_with("Primero"))
            .unwrap()
    };
    assert!(get().reason.contains("posteriores"));
    crate::recovery::add(&lab, c, b, "Reutilizar", Some(&p)).unwrap();
    assert!(get().reason.contains("compartida"));
    let other = store::add_client(&db, "Otro", "Dos").unwrap();
    assert!(list(&db, other).unwrap().is_empty());
}
#[test]
fn v6_backup_preserves_jobs_and_inits_inventory_once() {
    let tmp = tempfile::tempdir().unwrap();
    let old = tmp.path().join("workspace-v6.sqlite3");
    let db = Connection::open(&old).unwrap();
    for schema in [
        include_str!("../sql/schema.sql"),
        include_str!("../sql/v2.sql"),
        include_str!("../sql/v3.sql"),
        include_str!("../sql/v4.sql"),
        include_str!("../sql/v5.sql"),
        include_str!("../sql/v6.sql"),
    ] {
        db.execute_batch(schema).unwrap()
    }
    let c = store::add_client(&db, "Bruma", "Demo").unwrap();
    let j = store::insert_job(&db, c, "11-20-26", "Cartel", false).unwrap();
    verified(&db, c, j);
    drop(db);
    let before = fs::read(&old).unwrap();
    assert_eq!(
        crate::upgrade::legacy(tmp.path()).unwrap(),
        Some(old.clone())
    );
    let dest = crate::upgrade::prepare(tmp.path(), Some(&old)).unwrap();
    assert_eq!(crate::upgrade::prepare(tmp.path(), None).unwrap(), dest);
    let db = store::connect(&dest).unwrap();
    assert!(list(&db, c).unwrap().is_empty());
    assert_eq!(store::jobs(&db, c).unwrap()[0].delivery, "verified");
    assert_eq!(fs::read(&old).unwrap(), before);
}

#[test]
fn unreadable_provider_registry_preserves_size_and_blocks_selection() {
    let (_tmp, lab, c) = fixture();
    let (j, _) = job(&lab, c, "Cubierta", 88);
    let db = store::connect(&lab.db).unwrap();
    verified(&db, c, j);
    scan_with_roots(
        &lab,
        c,
        &AtomicBool::new(false),
        &storage_scan::SyncRoots::default(),
        Some("Consulta denegada"),
    )
    .unwrap();
    let row = list(&db, c)
        .unwrap()
        .into_iter()
        .find(|r| r.path.ends_with("Cubierta"))
        .unwrap();
    assert!(!row.eligible);
    assert_eq!(row.bytes, Some(88));
    assert_eq!(row.state, "Requiere revisión");
}

#[test]
fn all_required_deliveries_of_current_cycle_need_verification() {
    let (_tmp, lab, c) = fixture();
    let (j, _) = job(&lab, c, "Editorial", 16);
    let db = store::connect(&lab.db).unwrap();
    db.execute("INSERT INTO deliveries(client_id,job_id,delivered_on,medium,notes,token) VALUES (?,?,'2025-12-01','Correo','','anterior')",params![c,j]).unwrap();
    verified(&db, c, j);
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    let row = list(&db, c)
        .unwrap()
        .into_iter()
        .find(|r| r.path.ends_with("Editorial"))
        .unwrap();
    assert!(!row.eligible);
    assert!(row.reason.contains("verificación manual"));
}

#[test]
fn native_inventory_uses_host_provider_permissions_and_reads_only_metadata() {
    let (_tmp, lab, c) = fixture();
    let (id, path) = job(&lab, c, "Pieza ficticia", 31);
    let db = store::connect(&lab.db).unwrap();
    verified(&db, c, id);
    scan(&lab, c, &AtomicBool::new(false), |_, _, _| {}).unwrap();
    let row = view(&lab, &db, c)
        .unwrap()
        .into_iter()
        .find(|r| r.path.ends_with("Pieza ficticia"))
        .unwrap();
    assert_eq!(row.bytes, Some(31));
    assert_eq!(row.files, Some(1));
    assert_eq!(Path::new(&row.absolute), path);
    match row.state.as_str() {
        "Disponible" => assert!(row.eligible),
        "Requiere revisión" => {
            assert!(!row.eligible);
            assert!(row.risk.contains("sincronizadas"));
        }
        other => panic!("Estado inesperado: {other}, {}", row.risk),
    }
    assert_eq!(fs::read(path.join("pieza.bin")).unwrap(), vec![7; 31]);
}
#[test]
fn v7_backup_preserves_protected_inventory_and_observations() {
    let tmp = tempfile::tempdir().unwrap();
    let old = tmp.path().join("workspace-v7.sqlite3");
    let db = Connection::open(&old).unwrap();
    for schema in [
        include_str!("../sql/schema.sql"),
        include_str!("../sql/v2.sql"),
        include_str!("../sql/v3.sql"),
        include_str!("../sql/v4.sql"),
        include_str!("../sql/v5.sql"),
        include_str!("../sql/v6.sql"),
        include_str!("../sql/v7.sql"),
    ] {
        db.execute_batch(schema).unwrap()
    }
    let c = store::add_client(&db, "Bruma", "Demo").unwrap();
    let j = store::insert_job(&db, c, "11-20-26", "Cartel", false).unwrap();
    verified(&db, c, j);
    db.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk,bytes,permanent) VALUES (?,'Origen','2026-01-01','Disponible','',75,1)",[c]).unwrap();
    drop(db);
    let before = fs::read(&old).unwrap();
    assert_eq!(
        crate::upgrade::legacy(tmp.path()).unwrap(),
        Some(old.clone())
    );
    let dest = crate::upgrade::prepare(tmp.path(), Some(&old)).unwrap();
    assert_eq!(crate::upgrade::prepare(tmp.path(), None).unwrap(), dest);
    let db = store::connect(&dest).unwrap();
    let r = list(&db, c).unwrap().remove(0);
    assert!(r.protected);
    assert_eq!(r.bytes, Some(75));
    assert_eq!(store::jobs(&db, c).unwrap()[0].delivery, "verified");
    assert_eq!(fs::read(&old).unwrap(), before);
}

#[test]
fn v8_history_migrates_once_without_inventing_a_transfer() {
    let tmp = tempfile::tempdir().unwrap();
    let old = tmp.path().join("workspace-v8.sqlite3");
    let db = Connection::open(&old).unwrap();
    for schema in [
        include_str!("../sql/schema.sql"),
        include_str!("../sql/v2.sql"),
        include_str!("../sql/v3.sql"),
        include_str!("../sql/v4.sql"),
        include_str!("../sql/v5.sql"),
        include_str!("../sql/v6.sql"),
        include_str!("../sql/v7.sql"),
        include_str!("../sql/v8.sql"),
    ] {
        db.execute_batch(schema).unwrap();
    }
    let c = store::add_client(&db, "Prueba", "Demo").unwrap();
    db.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk) VALUES (?,'Prueba','2026-01-01','Disponible','')",[c]).unwrap();
    let id = db.last_insert_rowid();
    for reason in [
        "Contenido comprobado. Envío bloqueado hasta validar la identidad",
        "Recurso protegido.",
    ] {
        db.execute("INSERT INTO cleanup_history(client_id,folder_id,path,started,result,detail) VALUES(?,?,'Prueba','2026-01-01','Bloqueada',?)",params![c,id,reason]).unwrap();
    }
    drop(db);
    let bytes = fs::read(&old).unwrap();
    assert_eq!(
        crate::upgrade::legacy(tmp.path()).unwrap(),
        Some(old.clone())
    );
    let active = crate::upgrade::prepare(tmp.path(), Some(&old)).unwrap();
    store::init(&active).unwrap();
    let db = store::connect(&active).unwrap();
    let events: String = db
        .query_row(
            "SELECT group_concat(result,'/') FROM (SELECT result FROM cleanup_history ORDER BY id)",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(events, "Comprobación correcta/Comprobación bloqueada");
    assert!(list(&db, c).unwrap()[0].retired.is_none());
    assert_eq!(bytes, fs::read(old).unwrap());
}

#[test]
fn four_marked_jobs_two_eligible_folders_with_two_historical_cycles() {
    let (_temp, lab, c) = fixture();
    let db = store::connect(&lab.db).unwrap();
    for name in ["Folleto", "Tarjeta", "Portada", "Guía"] {
        let (id, _) = job(&lab, c, name, 4);
        verified(&db, c, id);
        if matches!(name, "Portada" | "Guía") {
            let rev = crate::recovery::add(&lab, c, id, "Corrección histórica", None).unwrap();
            store::update_state(&db, c, id, "production", "finished").unwrap();
            db.execute("INSERT INTO deliveries(client_id,job_id,revision_id,delivered_on,medium,notes,token) VALUES (?,?,?,'2026-01-02','Otro','','segunda')",params![c,id,rev]).unwrap();
            crate::delivery::verify(&db, c, id, db.last_insert_rowid(), "Muestra").unwrap();
        }
    }
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    assert_eq!(
        store::jobs(&db, c)
            .unwrap()
            .iter()
            .filter(|j| j.retention == "review")
            .count(),
        4
    );
    let rows = list(&db, c).unwrap();
    assert_eq!(rows.iter().filter(|r| r.eligible).count(), 2);
    let blocked: Vec<_> = rows.iter().filter(|r| r.claims.len() == 2).collect();
    assert_eq!(blocked.len(), 2);
    let id = blocked[0].claims[0].job;
    let explanation = job_assessments(&lab, &db, c, id).unwrap();
    assert_eq!(explanation.len(), 1);
    assert_eq!(explanation[0].row.reason, blocked[0].reason);
    assert_eq!(explanation[0].row.id, blocked[0].id);
    assert_eq!(explanation[0].row.checked, blocked[0].checked);
    assert_eq!(explanation[0].row.bytes, Some(4));
    assert!(job_assessments(&lab, &db, c + 1, id).is_err());
    assert!(blocked
        .iter()
        .all(|r| !r.eligible && r.reason.contains("misma ruta")));
    assert_eq!(
        rows.iter()
            .filter(|r| r.eligible)
            .map(|r| r.bytes.unwrap())
            .sum::<i64>(),
        8
    );
}

#[test]
fn contextual_assessment_keeps_inventory_and_administrative_states() {
    let (_tmp, lab, c) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let (archived, path) = job(&lab, c, "Archivo ficticio", 0);
    let (removed, _) = job(&lab, c, "Retirada ficticia", 3);
    let (undecided, _) = job(&lab, c, "Sin decisión", 2);
    for (id, lifecycle) in [(archived, "archived"), (removed, "removed")] {
        verified(&db, c, id);
        crate::admin::change(&mut store::connect(&lab.db).unwrap(), c, id, lifecycle).unwrap();
    }
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    let rows = view(&lab, &db, c).unwrap();
    let archived_row = &job_assessments(&lab, &db, c, archived).unwrap()[0].row;
    let same_row = rows.iter().find(|row| row.id == archived_row.id).unwrap();
    assert_eq!(archived_row.absolute, path.to_string_lossy());
    assert_eq!(archived_row.eligible, same_row.eligible);
    assert_eq!(archived_row.reason, same_row.reason);
    assert_eq!(archived_row.bytes, Some(0));
    assert!(archived_row.has_evidence);
    assert!(archived_row.eligible);
    assert_eq!(archived_row.claims[0].lifecycle, "archived");
    let removed_row = &job_assessments(&lab, &db, c, removed).unwrap()[0].row;
    assert!(!removed_row.eligible);
    assert!(removed_row.reason.contains("papelera"));
    let undecided_row = &job_assessments(&lab, &db, c, undecided).unwrap()[0].row;
    assert_eq!(undecided_row.claims[0].retention, "unspecified");
    assert!(!undecided_row.eligible);
    assert!(!undecided_row.has_evidence);
    for (row, id) in [(archived_row, archived), (removed_row, removed)] {
        db.execute(
            "INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail)
             VALUES (?,?,?,?,'2026-01-01','Simulación','Muestra ficticia')",
            params![c, row.id, row.path, id],
        )
        .unwrap();
    }
    db.execute(
        "INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail)
         VALUES (?,?,?,?,'2026-01-01','Simulación','Otro encargo')",
        params![c, archived_row.id, archived_row.path, removed],
    )
    .unwrap();
    assert_eq!(
        job_assessments(&lab, &db, c, archived).unwrap()[0]
            .history
            .len(),
        1
    );
    assert_eq!(
        job_assessments(&lab, &db, c, removed).unwrap()[0]
            .history
            .len(),
        1
    );
}

#[test]
fn closed_source_and_later_adjustment_have_independent_deliveries_and_eligibility() {
    let (_tmp, lab, c) = fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let day = chrono::Local::now();
    let draft = |kind: &str, source| crate::scopes::Draft {
        title: "Pieza editorial".into(),
        priority: Some(2),
        kind: kind.into(),
        job: source,
        folder: true,
    };
    let (_, created) = crate::scopes::save(
        &mut db,
        c,
        "00000000-0000-0000-0000-000000000001",
        "Original",
        &[draft("new", None)],
        day - chrono::Duration::days(1),
    )
    .unwrap();
    let original = created[0];
    lab.provision(original).unwrap();
    for status in ["active", "review", "waiting", "active"] {
        store::update_state(&db, c, original, "production", status).unwrap();
    }
    verified(&db, c, original);
    let token = "00000000-0000-0000-0000-000000000002";
    let (scope, created) = crate::scopes::save(
        &mut db,
        c,
        token,
        "Nueva solicitud",
        &[draft("adjustment", Some(original))],
        day,
    )
    .unwrap();
    let adjustment = created[0];
    lab.provision(adjustment).unwrap();
    assert_ne!(
        lab.folders(original).unwrap()[2].path,
        lab.folders(adjustment).unwrap()[2].path
    );
    assert_eq!(
        crate::scopes::save(
            &mut db,
            c,
            token,
            "Nueva solicitud",
            &[draft("adjustment", Some(original))],
            day
        )
        .unwrap(),
        (scope, vec![])
    );
    let jobs = store::jobs(&db, c).unwrap();
    assert_eq!(jobs[0].source_id, Some(original));
    assert_eq!(jobs[0].delivery, "none");
    assert_eq!(jobs[1].delivery, "verified");
    assert_eq!(jobs[1].production, "finished");
    assert!(jobs[1].link_id.is_some());
    assert!(jobs.iter().all(|j| j.current_revision.is_none()));
    let history = crate::scopes::list(&db, c).unwrap();
    assert_eq!(history[0].items[0].job, adjustment);
    assert_eq!(history[0].items[0].kind, "adjustment");
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    assert_eq!(
        list(&db, c).unwrap().iter().filter(|r| r.eligible).count(),
        1
    );
    verified(&db, c, adjustment);
    fixture_scan(&lab, c, &AtomicBool::new(false)).unwrap();
    drop(db);
    let db = store::connect(&lab.db).unwrap();
    assert_eq!(
        list(&db, c).unwrap().iter().filter(|r| r.eligible).count(),
        2
    );
    let jobs = store::jobs(&db, c).unwrap();
    assert_ne!(jobs[0].link_id, jobs[1].link_id);
}

#[test]
fn partial_inventory_reports_bounded_relative_examples_and_blocks_cleanup() {
    let (_temp, lab, c) = fixture();
    let (id, path) = job(&lab, c, "Atlas", 8);
    let db = store::connect(&lab.db).unwrap();
    verified(&db, c, id);
    let mut handles = Vec::new();
    for i in 0..20 {
        let file = path.join(format!("~bloqueado{i}.tmp"));
        handles.push(fs::OpenOptions::new().write(true).create_new(true).share_mode(0).open(file).unwrap());
    }
    let report = scan_report_with_roots(&lab, c, &AtomicBool::new(false),
        &storage_scan::SyncRoots::default(), None, |_, _, _| {}).unwrap();
    assert_eq!(report.omissions.len(), 16);
    assert!(report.omissions.iter().all(|(p, why)| p.starts_with(r"11-20-26\Atlas\~bloqueado") && why.contains("bloqueado")));
    let row = report.rows.iter().find(|row| row.kind == "Encargo").unwrap();
    assert_eq!((row.state.as_str(), row.bytes, row.skipped), ("Parcial", Some(8), 20));
    assert!(!row.has_evidence && !row.eligible && !row.can_authorize);
}

#[test]
#[ignore = "medición por etapa con SQLite y dos encargos ficticios"]
fn bench_scan_stages() {
    let (_temp, lab, c) = fixture();
    let (id, _) = job(&lab, c, "Cartel", 16 * 1024 * 1024);
    job(&lab, c, "Folleto", 4096);
    verified(&store::connect(&lab.db).unwrap(), c, id);
    for _ in 0..3 {
        let start = Instant::now();
        let mut last = start;
        let mut current = ScanStage::Preparing;
        let mut stages = Vec::new();
        let result = scan_report_with_roots(&lab, c, &AtomicBool::new(false),
            &storage_scan::SyncRoots::default(), None, |stage, _, _| {
                if current != stage {
                    let now = Instant::now();
                    stages.push((current, (now - last).as_micros()));
                    current = stage;
                    last = now;
                }
            }).unwrap();
        stages.push((current, last.elapsed().as_micros()));
        eprintln!("scan_total_us={} stages_us={stages:?}", start.elapsed().as_micros());
        assert_eq!(result.rows.iter().filter(|r| r.eligible).count(), 1);
        assert!(result.warning.is_empty());
    }
}

#[test]
fn discovered_external_folder_is_measured_by_its_enumerated_name() {
    let (_temp, lab, c) = fixture();
    let folder = lab.arena.join("Demo").join(" ~Arte externo");
    fs::create_dir(&folder).unwrap();
    fs::write(folder.join("Muestra~.bin"), [1; 37]).unwrap();
    let report = scan_report_with_roots(&lab, c, &AtomicBool::new(false),
        &storage_scan::SyncRoots::default(), None, |_, _, _| {}).unwrap();
    assert!(report.warning.is_empty());
    let row = report.rows.iter().find(|r| r.path == " ~Arte externo").unwrap();
    assert_eq!((row.bytes, row.files, row.skipped), (Some(37), Some(1), 0));
    assert!(!row.eligible && !row.has_evidence);
}

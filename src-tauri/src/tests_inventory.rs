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
    scan(&lab, c, &AtomicBool::new(false)).unwrap();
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

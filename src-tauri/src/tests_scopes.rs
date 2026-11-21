use super::*;
use rusqlite::params;
use scopes::Draft;

const A: &str = "00000000-0000-4000-8000-000000000001";
const B: &str = "00000000-0000-4000-8000-000000000002";
fn new(title: &str, folder: bool) -> Draft {
    Draft {
        title: title.into(),
        kind: "new".into(),
        priority: Some(1),
        job: None,
        folder,
    }
}
fn revision(job: i64) -> Draft {
    Draft {
        title: "Ajuste de tipografía".into(),
        priority: Some(2),
        job: Some(job),
        kind: "revision".into(),
        folder: false,
    }
}
#[test]
fn migrates_v1_once_without_touching_folders() {
    let temp = tempfile::TempDir::new().unwrap();
    let path = temp.path().join("v1.sqlite3");
    let db = rusqlite::Connection::open(&path).unwrap();
    db.execute_batch(include_str!("../sql/schema.sql")).unwrap();
    db.execute_batch("INSERT INTO clients VALUES(13,'Demo','Demo'); INSERT INTO jobs VALUES(48,13,'11-20-26','Antes','ready',''),(49,13,'11-20-26','Pendiente','error','sin acceso')").unwrap();
    drop(db);
    store::init(&path).unwrap();
    store::init(&path).unwrap();
    let db = store::connect(&path).unwrap();
    assert_eq!(
        store::location(&db, 48).unwrap(),
        (
            "Demo".into(),
            "11-20-26".into(),
            Some("Antes".into()),
            "ready".into()
        )
    );
    let jobs = store::jobs(&db, 13).unwrap();
    assert_eq!(jobs[0].id, 49);
    assert_eq!(jobs[0].detail, "sin acceso");
    assert!(!temp.path().join("Demo").exists());
    let (_, create) = scopes::save(
        &mut store::connect(&path).unwrap(),
        13,
        A,
        "ajuste",
        &[revision(48)],
        chrono::Local::now(),
    )
    .unwrap();
    assert!(create.is_empty());
}
#[test]
fn unicode_and_dos_devices() {
    for title in [
        "Diseño – ilustración",
        "貼紙 para café ☕",
        "Identidad v2.1",
        "Cafe\u{301}",
    ] {
        assert!(fsops::name(title).is_ok());
    }
    for title in [
        "LPT¹.txt",
        "COM²",
        "NUL .png",
        "CONOUT$.txt",
        "a|b",
        "A?B",
        "..",
    ] {
        assert!(fsops::name(title).is_err());
    }
}
#[test]
fn disk_collision_and_unicode_homonyms_keep_original_bytes() {
    let (_temp, lab, client) = tests::fixture();
    let date = lab.arena.join("Demo/11-20-26");
    let occupied = date.join("Diseño");
    fs::create_dir_all(&occupied).unwrap();
    fs::write(occupied.join("muestra"), b"original").unwrap();
    let db = store::connect(&lab.db).unwrap();
    for title in ["Diseño", "DISEÑO"] {
        let job = store::insert_job(&db, client, "11-20-26", title, true).unwrap();
        lab.provision(job).unwrap();
        assert_ne!(lab.folders(job).unwrap()[3].path, occupied);
    }
    assert_eq!(fs::read_dir(&date).unwrap().count(), 3);
    assert_eq!(fs::read(occupied.join("muestra")).unwrap(), b"original");
}
#[test]
fn manual_and_parsed_items_persist_across_scopes_and_retries() {
    let (_temp, lab, client) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let items = [
        new("Diseño editorial", true),
        new("Brief / sin carpeta", false),
    ];
    let original = "  P1: Diseño editorial\r\nBrief / sin carpeta  ";
    let now = chrono::Local::now();
    let (id, create) = scopes::save(&mut db, client, A, original, &items, now).unwrap();
    assert_eq!(create.len(), 1);
    lab.provision(create[0]).unwrap();
    assert_eq!(
        scopes::save(&mut db, client, A, original, &items, now).unwrap(),
        (id, vec![])
    );
    assert!(scopes::save(&mut db, client, A, "otro", &items, now).is_err());
    let (_, create_revision) =
        scopes::save(&mut db, client, B, "", &[revision(create[0])], now).unwrap();
    assert!(create_revision.is_empty());
    drop(db);
    let db = store::connect(&lab.db).unwrap();
    let history = scopes::list(&db, client).unwrap();
    assert_eq!(history.len(), 2);
    assert_eq!(history[1].original, original);
    assert_eq!(history[1].items[0].job, history[0].items[0].job);
    assert_eq!(history[0].items[0].priority, Some(2));
    assert_eq!(store::jobs(&db, client).unwrap().len(), 2);
    assert_eq!(
        fs::read_dir(lab.folders(create[0]).unwrap()[2].path.clone())
            .unwrap()
            .count(),
        1
    );
}
#[test]
fn cross_client_revision_rolls_back_entire_batch() {
    let (_temp, lab, client) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let other = store::add_client(&db, "Cliente B", "Otra raiz").unwrap();
    let secret = store::insert_job(&db, other, "11-20-26", "Otro", false).unwrap();
    assert!(scopes::save(
        &mut db,
        client,
        A,
        "",
        &[new("Primero", true), revision(secret)],
        chrono::Local::now()
    )
    .is_err());
    assert!(store::jobs(&db, client).unwrap().is_empty());
    assert!(scopes::list(&db, client).unwrap().is_empty());
    assert_eq!(fs::read_dir(lab.arena.join("Demo")).unwrap().count(), 0);
}
#[test]
fn missing_revision_folder_remains_missing_and_linked() {
    let (_temp, lab, client) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let job = store::insert_job(&db, client, "11-20-26", "Portada", true).unwrap();
    lab.provision(job).unwrap();
    let path = lab.folders(job).unwrap()[3].path.clone();
    fs::remove_dir(&path).unwrap(); // fixture only
    let (_, to_create) = scopes::save(
        &mut db,
        client,
        A,
        "Ajustes",
        &[revision(job)],
        chrono::Local::now(),
    )
    .unwrap();
    assert!(to_create.is_empty() && lab.folders(job).is_err() && !path.exists());
    assert_eq!(scopes::list(&db, client).unwrap()[0].items[0].job, job);
    let duplicate = store::insert_job(&db, client, "11-20-26", "Portada", true).unwrap();
    lab.provision(duplicate).unwrap();
    assert!(!path.exists());
}
#[test]
fn failure_after_scope_commit_preserves_history_and_other_jobs() {
    let (_temp, lab, client) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let now = chrono::Local::now();
    fs::write(
        lab.arena
            .join("Demo")
            .join(now.format("%m-%d-%y").to_string()),
        b"obstacle",
    )
    .unwrap();
    let (id, jobs) = scopes::save(
        &mut db,
        client,
        A,
        "manual",
        &[new("Pieza", true), new("Nota", false)],
        now,
    )
    .unwrap();
    assert!(lab.provision(jobs[0]).is_err());
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM scope_items WHERE scope_id=?",
            params![id],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        2
    );
    assert_eq!(store::location(&db, jobs[0]).unwrap().3, "error");
}

#[test]
fn parallel_scope_submissions_keep_one_identity() {
    let (_temp, lab, client) = tests::fixture();
    std::thread::scope(|threads| {
        let first = threads.spawn(|| {
            apply_scope(&lab, client, A, "Documento", &[new("Documento", true)])
                .unwrap()
                .id
        });
        let second = threads.spawn(|| {
            apply_scope(&lab, client, A, "Documento", &[new("Documento", true)])
                .unwrap()
                .id
        });
        assert_eq!(first.join().unwrap(), second.join().unwrap());
    });
    let db = store::connect(&lab.db).unwrap();
    assert_eq!(store::jobs(&db, client).unwrap().len(), 1);
    assert_eq!(scopes::list(&db, client).unwrap().len(), 1);
}
#[test]
fn mixed_scope_returns_warning_for_missing_revision_without_recreating_it() {
    let (_temp, lab, client) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let old = store::insert_job(&db, client, "10-29-26", "Viejo", true).unwrap();
    lab.provision(old).unwrap();
    let path = lab.folders(old).unwrap()[3].path.clone();
    fs::remove_dir(&path).unwrap(); // fixture only
    let saved = apply_scope(
        &lab,
        client,
        A,
        "Brief",
        &[revision(old), new("Catálogo", true), new("Nota", false)],
    )
    .unwrap();
    assert_eq!(saved.warnings.len(), 1);
    assert!(!path.exists());
    assert_eq!(scopes::list(&db, client).unwrap()[0].items.len(), 3);
    assert_eq!(
        store::jobs(&db, client)
            .unwrap()
            .iter()
            .filter(|j| j.status == "none")
            .count(),
        1
    );
}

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

#[test]
fn based_on_is_repeatable_and_rejects_cycles_and_cross_client_references() {
    let (_tmp, lab, c) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let source = store::insert_job(&db, c, "11-20-26", "Original", false).unwrap();
    let mut input = scopes::Addition {
        name: "Ilustración".into(),
        token: A.into(),
        folder: true,
        relation: Some(scopes::Relation {
            source,
            kind: "adjustment".into(),
        }),
    };
    assert!(scopes::create_in_scope(&mut db, c, None, &input).is_err());
    input.relation.as_mut().unwrap().kind = "based_on".into();
    let other = store::add_client(&db, "Otro", "Otro").unwrap();
    assert!(scopes::create_in_scope(&mut db, other, None, &input).is_err());
    let id = scopes::create_in_scope(&mut db, c, None, &input).unwrap();
    assert_eq!(
        scopes::create_in_scope(&mut db, c, None, &input).unwrap(),
        id
    );
    assert!(db
        .execute(
            "INSERT INTO job_relations VALUES (?,?,?,'based_on')",
            params![c, source, id]
        )
        .is_err());
    assert!(db
        .execute(
            "UPDATE job_relations SET source_id=job_id WHERE job_id=?",
            [id]
        )
        .is_err());
    assert_eq!(store::jobs(&db, c).unwrap().len(), 2);
    assert!(store::jobs(&db, other).unwrap().is_empty());
}

#[test]
fn new_folder_respects_missing_historical_revision_path() {
    let (_tmp, lab, c) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let old = store::insert_job(&db, c, "11-19-26", "Anterior", false).unwrap();
    db.execute("INSERT INTO revisions(client_id,job_id,title,created,relative_folder) VALUES (?,?,'Anterior','2026-11-20','11-20-26/Portada/Capas')",params![c,old]).unwrap();
    let id = store::insert_job(&db, c, "11-20-26", "Portada", true).unwrap();
    lab.provision(id).unwrap();
    let dirs = lab.folders(id).unwrap();
    assert!(!dirs[2].path.join("Portada").exists());
    assert_ne!(dirs[3].path.file_name().unwrap(), "Portada");
}

#[test]
fn v9_backup_preserves_original_scope_revision_deliveries_and_paths() {
    let tmp = tempfile::tempdir().unwrap();
    let original = tmp.path().join("workspace-v9.sqlite3");
    let db = rusqlite::Connection::open(&original).unwrap();
    for schema in [
        include_str!("../sql/schema.sql"),
        include_str!("../sql/v2.sql"),
        include_str!("../sql/v3.sql"),
        include_str!("../sql/v4.sql"),
        include_str!("../sql/v5.sql"),
        include_str!("../sql/v6.sql"),
        include_str!("../sql/v7.sql"),
        include_str!("../sql/v8.sql"),
        include_str!("../sql/v9.sql"),
    ] {
        db.execute_batch(schema).unwrap();
    }
    let c = store::add_client(&db, "Muestra", "Demo").unwrap();
    let j = store::insert_job(&db, c, "11-20-26", "Portada", true).unwrap();
    db.execute(
        "UPDATE jobs SET folder='Portada',status='ready' WHERE id=?",
        [j],
    )
    .unwrap();
    db.execute("INSERT INTO scopes(client_id,token,original,created) VALUES (?,'demo','Texto íntegro','2026-11-20')",[c]).unwrap();
    let scope = db.last_insert_rowid();
    for position in [0, 1] {
        db.execute(
            "INSERT INTO scope_items VALUES (?,?,?,?, 'revision','Ajuste',2)",
            params![c, scope, position, j],
        )
        .unwrap();
        let rev: i64 = db
            .query_row(
                "SELECT id FROM revisions WHERE scope_id=? AND position=?",
                params![scope, position],
                |r| r.get(0),
            )
            .unwrap();
        db.execute("INSERT INTO deliveries(client_id,job_id,revision_id,delivered_on,medium,notes,token,url) VALUES (?,?,?,'2026-11-20','Otro','',?,'https://example.invalid/muestra')",params![c,j,rev,position.to_string()]).unwrap();
    }
    drop(db);
    let before = fs::read(&original).unwrap();
    let path =
        upgrade::prepare(tmp.path(), upgrade::legacy(tmp.path()).unwrap().as_deref()).unwrap();
    assert_eq!(before, fs::read(&original).unwrap());
    assert_eq!(path, upgrade::prepare(tmp.path(), None).unwrap());
    let db = store::connect(&path).unwrap();
    let scope = scopes::list(&db, c).unwrap().remove(0);
    assert_eq!(scope.original, "Texto íntegro");
    assert_eq!(scope.items.len(), 2);
    let jobs = store::jobs(&db, c).unwrap();
    assert_eq!(jobs[0].folder.as_deref(), Some("Portada"));
    assert!(jobs[0].source_id.is_none());
    let links:i64=db.query_row("SELECT COUNT(*) FROM deliveries d JOIN revisions r ON r.id=d.revision_id AND r.job_id=d.job_id WHERE d.url='https://example.invalid/muestra'",[],|r|r.get(0)).unwrap();
    assert_eq!(links, 2);
    let backup = fs::read_dir(tmp.path())
        .unwrap()
        .flatten()
        .find(|e| e.file_name().to_string_lossy().starts_with("respaldo-"))
        .unwrap();
    let v: i64 = store::connect(&backup.path())
        .unwrap()
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    assert_eq!(v, 9);
}

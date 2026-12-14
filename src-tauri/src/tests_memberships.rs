use super::{
    admin,
    memberships::{apply, Edit, Receipt},
    scopes, store, upgrade,
};
use rusqlite::Connection;
use std::{
    fs,
    path::Path,
    sync::{Arc, Barrier},
};

fn token(n: u32) -> String {
    format!("00000000-0000-4000-8000-{n:012x}")
}
fn change(db: &mut Connection, n: u32, edit: Edit) -> Result<Receipt, String> {
    apply(db, 1, 1, &token(n), edit)
}
fn scalar(db: &Connection, sql: &str) -> i64 {
    db.query_row(sql, [], |r| r.get(0)).unwrap()
}
fn seed(db: &Connection) {
    db.execute_batch("INSERT INTO clients VALUES(1,'Taller ficticio','Taller'),(2,'Otro ficticio','Otro');
    INSERT INTO jobs(id,client_id,day,name,status) VALUES(1,1,'11-20-26','Portada','none'),(2,2,'11-19-26','Otro','none'),(3,1,'11-18-26','Cartel','none');
    INSERT INTO scopes VALUES(1,1,'a','Texto A','2026-11-20T10:00:00Z'),(2,1,'b','Texto B','2026-11-20T11:00:00Z'),(3,2,'c','Texto C','2026-11-19T10:00:00Z');").unwrap();
}
fn v10(path: &Path) {
    let db = Connection::open(path).unwrap();
    for sql in [
        include_str!("../sql/schema.sql"),
        include_str!("../sql/v2.sql"),
        include_str!("../sql/v3.sql"),
        include_str!("../sql/v4.sql"),
        include_str!("../sql/v5.sql"),
        include_str!("../sql/v6.sql"),
        include_str!("../sql/v7.sql"),
        include_str!("../sql/v8.sql"),
        include_str!("../sql/v9.sql"),
        include_str!("../sql/v10.sql"),
    ] {
        db.execute_batch(sql).unwrap();
    }
    seed(&db);
    db.execute_batch("INSERT INTO scope_items VALUES(1,1,0,1,'new','Título original',4),(1,1,1,1,'revision','Revisión',2),(1,2,0,1,'new','Alta posterior',1),(2,3,0,2,'new','Otro',NULL);
    INSERT INTO scope_origins VALUES(2,0,1,'2026-11-25T09:00:00Z');
    INSERT INTO scope_additions VALUES(1,1,'alta',1,'Portada',0);
    INSERT INTO independent_requests VALUES(1,'independiente',3,'Cartel');
    INSERT INTO job_relations VALUES(1,3,1,'based_on');
    INSERT INTO deliveries VALUES(1,1,1,1,'2026-11-23','Otro','https://example.invalid/material','','entrega');
    INSERT INTO verifications VALUES(1,'2026-11-24','Muestra');
    UPDATE jobs SET lifecycle='archived' WHERE id=2;
    UPDATE jobs SET folder='Portada',production='review',retention='protect' WHERE id=1;").unwrap();
}
#[test]
fn v10_roundtrip_preserves_evidence_and_inferred_dates() {
    let tmp = tempfile::tempdir().unwrap();
    let source = tmp.path().join("workspace-v10.sqlite3");
    v10(&source);
    let bytes = fs::read(&source).unwrap();
    assert_eq!(upgrade::legacy(tmp.path()).unwrap().as_ref(), Some(&source));
    let active = upgrade::prepare(tmp.path(), Some(&source)).unwrap();
    assert_eq!(fs::read(&source).unwrap(), bytes);
    let mut db = store::connect(&active).unwrap();
    assert_eq!(scalar(&db, "SELECT count(*) FROM scope_memberships"), 3);
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM scope_item_memberships"),
        4
    );
    assert_eq!(
        scalar(
            &db,
            "SELECT count(DISTINCT membership_id) FROM scope_item_memberships WHERE scope_id=1"
        ),
        1
    );
    assert_eq!(scalar(&db,"SELECT inferred FROM scope_memberships WHERE scope_id=1 AND started_at='2026-11-20T10:00:00Z'"),1);
    assert_eq!(scalar(&db,"SELECT inferred FROM scope_memberships WHERE scope_id=2 AND started_at='2026-11-25T09:00:00Z'"),0);
    let first = scalar(&db, "SELECT id FROM scope_memberships WHERE scope_id=1");
    let witness = tmp.path().join("testigo.txt");
    fs::write(&witness, b"material ficticio").unwrap();
    change(&mut db, 1, Edit::Unlink { expected: first }).unwrap();
    let items = scopes::list(&db, 1).unwrap();
    let scope = items.iter().find(|s| s.id == 1).unwrap();
    assert_eq!(scope.items.len(), 2);
    assert_eq!(scope.active_job_count, 0);
    let history = super::memberships::list(&db, 1, Some(1)).unwrap();
    assert_eq!(history.len(), 2);
    assert_eq!(history.iter().filter(|m| m.ended_at.is_none()).count(), 1);
    assert_eq!(super::memberships::list(&db, 2, None).unwrap().len(), 1);
    assert!(super::memberships::list(&db, 2, Some(1)).is_err());
    assert_eq!(scope.items[0].membership_id, first);
    let job = store::jobs(&db, 1)
        .unwrap()
        .into_iter()
        .find(|j| j.id == 1)
        .unwrap();
    assert_eq!(
        (
            job.scopes.as_str(),
            job.day.as_str(),
            job.production.as_str(),
            job.folder.as_deref(),
            job.current_revision,
            job.priority,
            job.delivery.as_str()
        ),
        (
            "2",
            "11-20-26",
            "review",
            Some("Portada"),
            Some(1),
            Some(2),
            "verified"
        )
    );
    assert_eq!(fs::read(witness).unwrap(), b"material ficticio");
    assert_eq!(
        scalar(
            &db,
            "SELECT count(*) FROM job_relations WHERE job_id=3 AND source_id=1"
        ),
        1
    );
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM pragma_foreign_key_check"),
        0
    );
    assert_eq!(upgrade::prepare(tmp.path(), None).unwrap(), active);
}
#[test]
fn requests_survive_conflict_rollback_reopen_and_reassociation() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("sample.db");
    store::init(&path).unwrap();
    let mut db = store::connect(&path).unwrap();
    seed(&db);
    let a = change(&mut db, 1, Edit::Associate { destination: 1 })
        .unwrap()
        .opened
        .unwrap();
    let b = change(&mut db, 2, Edit::Associate { destination: 2 })
        .unwrap()
        .opened
        .unwrap();
    for dest in [1, 2, 3] {
        assert!(change(
            &mut db,
            3,
            Edit::Change {
                expected: a,
                destination: dest
            }
        )
        .is_err());
    }
    assert_eq!(
        scalar(
            &db,
            "SELECT count(*) FROM scope_memberships WHERE ended_at IS NULL"
        ),
        2
    );
    change(&mut db, 3, Edit::Unlink { expected: b }).unwrap();
    db.execute_batch("CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON scope_membership_requests BEGIN SELECT RAISE(ABORT,'fallo ficticio'); END;").unwrap();
    assert!(change(
        &mut db,
        4,
        Edit::Change {
            expected: a,
            destination: 2
        }
    )
    .is_err());
    assert_eq!(
        scalar(
            &db,
            "SELECT count(*) FROM scope_memberships WHERE ended_at IS NULL AND scope_id=1"
        ),
        1
    );
    db.execute_batch("DROP TRIGGER fail_receipt").unwrap();
    let result = change(
        &mut db,
        4,
        Edit::Change {
            expected: a,
            destination: 2,
        },
    )
    .unwrap();
    let new_a = change(&mut db, 5, Edit::Associate { destination: 1 })
        .unwrap()
        .opened
        .unwrap();
    assert_ne!(a, new_a);
    drop(db);
    let mut db = store::connect(&path).unwrap();
    for state in ["archived", "removed"] {
        admin::change(&mut db, 1, 1, state).unwrap();
        assert_eq!(
            change(
                &mut db,
                4,
                Edit::Change {
                    expected: a,
                    destination: 2
                }
            )
            .unwrap(),
            result
        );
        assert!(change(&mut db, 6, Edit::Unlink { expected: new_a }).is_err());
        admin::change(&mut db, 1, 1, "current").unwrap();
    }
    assert!(change(&mut db, 6, Edit::Unlink { expected: a }).is_err());
    assert!(apply(&mut db, 2, 2, &token(7), Edit::Unlink { expected: new_a }).is_err());
    assert!(apply(&mut db, 2, 1, &token(8), Edit::Associate { destination: 3 }).is_err());
    assert!(change(&mut db, 4, Edit::Unlink { expected: new_a }).is_err());
    assert_eq!(
        scalar(
            &db,
            "SELECT count(*) FROM scope_memberships WHERE ended_at IS NULL"
        ),
        2
    );
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM scope_membership_requests"),
        5
    );
}
#[test]
fn concurrent_connections_commit_one_receipt() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("sample.db");
    store::init(&path).unwrap();
    seed(&store::connect(&path).unwrap());
    let barrier = Arc::new(Barrier::new(2));
    let workers: Vec<_> = (0..2)
        .map(|_| {
            let barrier = barrier.clone();
            let path = path.clone();
            std::thread::spawn(move || {
                let mut db = store::connect(&path).unwrap();
                barrier.wait();
                change(&mut db, 1, Edit::Associate { destination: 1 }).unwrap()
            })
        })
        .collect();
    let receipts: Vec<_> = workers.into_iter().map(|w| w.join().unwrap()).collect();
    assert_eq!(receipts[0], receipts[1]);
    let db = store::connect(&path).unwrap();
    assert_eq!(scalar(&db, "SELECT count(*) FROM scope_memberships"), 1);
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM scope_membership_requests"),
        1
    );
}

#[test]
fn documentary_writer_replays_keep_closed_periods_closed() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("sample.db");
    store::init(&path).unwrap();
    let mut db = store::connect(&path).unwrap();
    seed(&db);
    let items = [scopes::Draft {
        title: "Vínculo inicial".into(),
        kind: "linked".into(),
        job: Some(1),
        folder: false,
        priority: Some(3),
    }];
    let now = chrono::Local::now();
    let (scope, _) = scopes::save(&mut db, 1, &token(12), "Brief ficticio", &items, now).unwrap();
    let addition = scopes::Addition {
        name: "Muestra".into(),
        token: token(13),
        folder: false,
        relation: None,
    };
    let added = scopes::create_in_scope(&mut db, 1, Some(scope), &addition).unwrap();
    scopes::append(&mut db, 1, scope, 3, false, None).unwrap();
    let entries = scopes::list(&db, 1).unwrap().remove(0).items;
    for item in entries {
        apply(
            &mut db,
            1,
            item.job,
            &token(20 + item.position as u32),
            Edit::Unlink {
                expected: item.membership_id,
            },
        )
        .unwrap();
    }
    assert_eq!(
        scopes::save(&mut db, 1, &token(12), "Brief ficticio", &items, now).unwrap(),
        (scope, vec![])
    );
    assert_eq!(
        scopes::create_in_scope(&mut db, 1, Some(scope), &addition).unwrap(),
        added
    );
    assert!(scopes::append(&mut db, 1, scope, 3, false, None).is_err());
    assert_eq!(
        scalar(
            &db,
            "SELECT count(*) FROM scope_memberships WHERE ended_at IS NULL"
        ),
        0
    );
}
#[test]
fn invalid_existing_destination_never_falls_back() {
    let tmp = tempfile::tempdir().unwrap();
    let source = tmp.path().join("workspace-v10.sqlite3");
    v10(&source);
    let bytes = fs::read(&source).unwrap();
    let dest = tmp.path().join(upgrade::ACTIVE);
    fs::write(&dest, b"destino ficticio ocupado").unwrap();
    assert!(upgrade::prepare(tmp.path(), Some(&source)).is_err());
    assert_eq!(fs::read(&dest).unwrap(), b"destino ficticio ocupado");
    assert_eq!(fs::read(source).unwrap(), bytes);
}

#[test]
fn migration_rejects_a_junction_in_the_source_path() {
    let tmp = tempfile::tempdir().unwrap();
    let original = tmp.path().join("origen");
    fs::create_dir(&original).unwrap();
    let source = original.join("muestra.sqlite3");
    v10(&source);
    let bytes = fs::read(&source).unwrap();
    let link = tmp.path().join("alias");
    crate::storage_validation::fixture_junction(&link, &original).unwrap();
    assert!(upgrade::prepare(tmp.path(), Some(&link.join("muestra.sqlite3"))).is_err());
    assert_eq!(fs::read(&source).unwrap(), bytes);
    assert!(!tmp.path().join(upgrade::ACTIVE).exists());
}

#[test]
fn v12_migration_preserves_v11_documents_and_rejects_partial_ddl() {
    let tmp = tempfile::Builder::new()
        .prefix("CW-Laboratorio-")
        .tempdir()
        .unwrap();
    let source = tmp.path().join("workspace-v11.sqlite3");
    v10(&source);
    let mut db = store::connect(&source).unwrap();
    db.execute_batch(include_str!("../sql/v11.sql")).unwrap();
    let first = scalar(&db, "SELECT id FROM scope_memberships WHERE scope_id=1");
    change(&mut db, 30, Edit::Unlink { expected: first }).unwrap();
    change(&mut db, 31, Edit::Associate { destination: 1 }).unwrap();
    db.execute_batch("INSERT INTO storage_paths(client_id,relative,checked,state,risk) VALUES(1,'histórica','2025','Ruta no encontrada','');
        INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail)
        VALUES(1,1,'histórica',1,'2025','Simulación','Muestra v11');").unwrap();
    drop(db);
    let original = fs::read(&source).unwrap();
    assert_eq!(upgrade::legacy(tmp.path()).unwrap(), Some(source.clone()));
    let active = upgrade::prepare(tmp.path(), Some(&source)).unwrap();
    let db = store::connect(&active).unwrap();
    assert_eq!(scalar(&db, "PRAGMA user_version"), store::SCHEMA_VERSION);
    assert_eq!(
        db.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
            .unwrap(),
        "ok"
    );
    for table in [
        "assistance_attempts",
        "assistance_events",
        "pragma_foreign_key_check",
    ] {
        assert_eq!(scalar(&db, &format!("SELECT count(*) FROM {table}")), 0);
    }
    assert_eq!(
        scalar(
            &db,
            "SELECT count(*) FROM scope_memberships WHERE ended_at IS NOT NULL"
        ),
        1
    );
    assert_eq!(scalar(&db, "SELECT count(*) FROM cleanup_history"), 1);
    assert_eq!(fs::read(&source).unwrap(), original);
    assert_eq!(upgrade::prepare(tmp.path(), None).unwrap(), active);

    let damaged = tmp.path().join("colisión-ficticia.sqlite3");
    fs::write(&damaged, original).unwrap();
    store::connect(&damaged)
        .unwrap()
        .execute_batch("CREATE TABLE assistance_events(ficticio TEXT)")
        .unwrap();
    assert!(store::init(&damaged).is_err());
    let db = store::connect(&damaged).unwrap();
    assert_eq!(scalar(&db, "PRAGMA user_version"), 11);
    assert_eq!(scalar(&db,"SELECT count(*) FROM sqlite_master WHERE name IN ('assistance_attempts','storage_client_folder')"),0);
}

#[test]
fn v13_activates_a_verified_copy_without_classifying_historical_absences() {
    let tmp = tempfile::tempdir().unwrap();
    let source = tmp.path().join(upgrade::PREVIOUS);
    v10(&source);
    let db = store::connect(&source).unwrap();
    db.execute_batch(include_str!("../sql/v11.sql")).unwrap();
    db.execute_batch(include_str!("../sql/v12.sql")).unwrap();
    db.execute_batch("INSERT INTO storage_paths(client_id,relative,checked,state,risk,bytes)
        VALUES(1,'11-20-26'||char(92)||'Portada','2026-12-01','Ruta no encontrada','',64);").unwrap();
    drop(db);
    let v12 = fs::read(&source).unwrap();
    assert_eq!(upgrade::legacy(tmp.path()).unwrap(), Some(source.clone()));
    let active = upgrade::prepare(tmp.path(), Some(&source)).unwrap();
    assert_ne!(active, source);
    assert_eq!(fs::read(&source).unwrap(), v12);
    let db = store::connect(&active).unwrap();
    assert_eq!(scalar(&db, "PRAGMA user_version"), 13);
    assert_eq!(scalar(&db, "SELECT count(*) FROM pragma_foreign_key_check"), 0);
    assert_eq!(scalar(&db, "SELECT count(*) FROM pragma_integrity_check WHERE integrity_check='ok'"), 1);
    assert_eq!(scalar(&db, "SELECT count(*) FROM manual_cleanups"), 0);
    assert_eq!(scalar(&db, "SELECT count(*) FROM cleanup_authorizations"), 0);
    assert_eq!(scalar(&db, "SELECT count(*) FROM deliveries JOIN verifications ON delivery_id=deliveries.id"), 1);
    let jobs = store::jobs(&db, 1).unwrap();
    assert_eq!(jobs.iter().find(|job| job.id == 1).unwrap().availability, "missing");
    assert_eq!(upgrade::prepare(tmp.path(), None).unwrap(), active);
}

#[test]
fn interrupted_v11_migration_keeps_original_and_validated_backup() {
    let tmp = tempfile::tempdir().unwrap();
    let source = tmp.path().join("workspace-v10.sqlite3");
    v10(&source);
    // Valid SQLite snapshot with a name collision that prevents v11 DDL.
    Connection::open(&source)
        .unwrap()
        .execute_batch("CREATE TABLE scope_memberships(ficticio TEXT)")
        .unwrap();
    let bytes = fs::read(&source).unwrap();
    assert!(upgrade::prepare(tmp.path(), Some(&source)).is_err());
    assert_eq!(fs::read(&source).unwrap(), bytes);
    assert!(!tmp.path().join(upgrade::ACTIVE).exists());
    let backup = fs::read_dir(tmp.path())
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .find(|path| {
            path.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("respaldo-")
        })
        .unwrap();
    assert_eq!(
        scalar(&store::connect(&backup).unwrap(), "PRAGMA user_version"),
        10
    );
}

#[test]
fn retirement_and_edit_serialize_between_connections() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("sample.db");
    store::init(&path).unwrap();
    let mut db = store::connect(&path).unwrap();
    seed(&db);
    let barrier = Arc::new(Barrier::new(2));
    let start = barrier.clone();
    let writer = std::thread::spawn(move || {
        let mut other = store::connect(&path).unwrap();
        start.wait();
        change(&mut other, 1, Edit::Associate { destination: 1 })
    });
    barrier.wait();
    admin::change(&mut db, 1, 1, "removed").unwrap();
    let committed = i64::from(writer.join().unwrap().is_ok());
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM scope_memberships"),
        committed
    );
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM scope_membership_requests"),
        committed
    );
    assert!(change(&mut db, 2, Edit::Associate { destination: 2 }).is_err());
}

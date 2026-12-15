use super::*;
use delivery::{Decision, NewDelivery};
use rusqlite::params;
use std::path::Path;

fn input(n: u64) -> NewDelivery {
    NewDelivery {
        revision: None,
        date: "2025-01-10".into(),
        medium: "Entrega directa".into(),
        url: None,
        notes: format!("Muestra {n}"),
        token: format!("00000000-0000-4000-8000-{n:012x}"),
    }
}
fn job(db: &rusqlite::Connection, client: i64, name: &str) -> i64 {
    store::insert_job(db, client, "01-10-25", name, true).unwrap()
}
#[test]
fn multiple_deliveries_preserve_history_even_when_retried() {
    let (_tmp, lab, c) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let j = job(&db, c, "Diseño");
    let mut first = input(1);
    first.medium = "Dropbox".into();
    first.url = Some("https://example.invalid/muestra".into());
    let id = delivery::record(&db, c, j, &first).unwrap();
    assert_eq!(delivery::record(&db, c, j, &first).unwrap(), id);
    delivery::verify(&db, c, j, id, "Portada y fotografías acordadas").unwrap();
    let snapshot = delivery::detail(&lab, c, j).unwrap().deliveries.remove(0);
    first.notes = "Distinto".into();
    assert!(delivery::record(&db, c, j, &first).is_err());
    let second = delivery::record(&db, c, j, &input(2)).unwrap();
    assert_ne!(id, second);
    assert_eq!(
        delivery::registered_url(&db, c, j, id).unwrap(),
        "https://example.invalid/muestra"
    );
    assert!(delivery::registered_url(&db, c + 9, j, id).is_err());
    assert!(delivery::registered_url(&db, c, j + 9, id).is_err());
    assert!(delivery::registered_url(&db, c, j, second).is_err());
    let rows = delivery::detail(&lab, c, j).unwrap().deliveries;
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[1], snapshot);
    assert_eq!(rows[0].url, None);
    assert_eq!(rows[0].verified_at, None);
    assert!(delivery::verify(&db, c, j, id, "Sustituir nota").is_err());
}
#[test]
fn independent_completion_verification_and_retention() {
    let (_t, lab, c) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let j = job(&db, c, "Nota");
    for field in [
        Decision::Finished,
        Decision::KeepLocal,
        Decision::Protected,
        Decision::ReviewCleanup,
    ] {
        delivery::policy(&db, c, j, field, true).unwrap();
    }
    let data = delivery::detail(&lab, c, j).unwrap();
    assert!(data.deliveries.is_empty());
    assert!(data.policy.finished);
    let id = delivery::record(&db, c, j, &input(1)).unwrap();
    delivery::policy(&db, c, j, Decision::Finished, false).unwrap();
    delivery::verify(&db, c, j, id, "").unwrap();
    let data = delivery::detail(&lab, c, j).unwrap();
    assert!(
        data.policy.keep_local
            && data.policy.protected
            && data.policy.review_cleanup
            && !data.policy.finished
    );
    assert!(data.deliveries[0].verified_at.is_some());
}
#[test]
fn recovery_keeps_original_path_and_links_existing_folder_read_only() {
    let (_t, lab, c) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let j = job(&db, c, "Otoño");
    lab.provision(j).unwrap();
    let original = lab.folders(j).unwrap()[3].path.clone();
    let id = delivery::record(&db, c, j, &input(1)).unwrap();
    fs::remove_dir(&original).unwrap(); // isolated empty fixture
    let old = delivery::detail(&lab, c, j).unwrap();
    assert!(!old.accessible);
    assert_eq!(old.deliveries[0].id, id);
    let path = lab.arena.join("Demo/Recuperado");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("testigo"), b"contenido ficticio").unwrap();
    let r = recovery::add(&lab, c, j, "Ajustar portada", Some(&path)).unwrap();
    let mut related = input(2);
    related.revision = Some(r);
    delivery::record(&db, c, j, &related).unwrap();
    let updated = delivery::detail(&lab, c, j).unwrap();
    assert_eq!(old.original, updated.original);
    assert!(!original.exists());
    assert_eq!(updated.deliveries[0].revision, Some(r));
    assert_eq!(updated.revisions[0].folder.as_deref(), Some("Recuperado"));
    assert_eq!(
        fs::read(path.join("testigo")).unwrap(),
        b"contenido ficticio"
    );
}
#[test]
fn client_job_revision_and_path_must_agree() {
    let (_t, lab, a) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let b = store::add_client(&db, "Otro", "Otro").unwrap();
    fs::create_dir(lab.arena.join("Otro")).unwrap();
    let j = job(&db, a, "Principal");
    let other = job(&db, b, "Otro");
    let sibling = job(&db, a, "Mismo cliente");
    let r = recovery::add(&lab, b, other, "Revisión B", None).unwrap();
    let mut d = input(1);
    d.revision = Some(r);
    assert!(delivery::record(&db, a, j, &d).is_err());
    d.revision = Some(recovery::add(&lab, a, sibling, "Revisión hermana", None).unwrap());
    assert!(delivery::record(&db, a, j, &d).is_err());
    assert!(delivery::record(&db, b, j, &input(2)).is_err());
    assert!(delivery::detail(&lab, b, j).is_err());
    let id = delivery::record(&db, a, j, &input(1)).unwrap();
    assert!(delivery::verify(&db, b, j, id, "").is_err());
    assert!(delivery::policy(&db, b, j, Decision::Protected, true).is_err());
    assert!(recovery::add(&lab, a, j, "Cruce", Some(&lab.arena.join("Otro"))).is_err());
    assert!(recovery::add(&lab, a, j, "Subir", Some(&lab.arena.join("Demo/../Otro"))).is_err());
}
#[test]
fn only_valid_recorded_https_links_and_delivery_dates() {
    for invalid in [
        "file:///demo",
        "javascript:example",
        "http://example.invalid",
        "https://name:pw@example.invalid/",
        "https://example.invalid/?access_token=fixture",
        "https://example.invalid/\n",
        "data:text/plain,demo",
        "https://example.invalid/#access_token=fixture",
    ] {
        assert!(delivery::valid_url(invalid).is_err());
    }
    assert!(delivery::valid_url("https://example.invalid/material").is_ok());
    let (_t, lab, c) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let j = job(&db, c, "Prueba");
    let mut d = input(1);
    d.date = "2025-02-30".into();
    assert!(delivery::record(&db, c, j, &d).is_err());
}
fn legacy(path: &Path) {
    let db = rusqlite::Connection::open(path).unwrap();
    db.execute_batch(include_str!("../sql/schema.sql")).unwrap();
    db.execute_batch(include_str!("../sql/v2.sql")).unwrap();
    db.execute_batch(
        "INSERT INTO clients VALUES(1,'Estudio','Demo');
    INSERT INTO jobs(id,client_id,day,name,status) VALUES(5,1,'01-10-25','Portada','none');
    INSERT INTO scopes VALUES(8,1,'muestra','Ajuste original','2025-01-10T12:00:00Z');
    INSERT INTO scope_items VALUES(1,8,0,5,'revision','Primera revisión',2);",
    )
    .unwrap();
}
#[test]
fn restores_selected_v2_snapshot_and_migrates_once() {
    let temp = tempfile::TempDir::new().unwrap();
    let base_guard = Dir::pin_app_data(temp.path()).unwrap();
    let _arena = base_guard.child("Laboratorio", true).unwrap();
    let old = temp.path().join("respaldo.sqlite3");
    legacy(&old);
    let bytes = fs::read(&old).unwrap();
    let path = upgrade::prepare(temp.path(), Some(&old)).unwrap();
    assert_eq!(fs::read(&old).unwrap(), bytes);
    assert_eq!(upgrade::prepare(temp.path(), None).unwrap(), path);
    store::init(&path).unwrap();
    let db = store::connect(&path).unwrap();
    let rev: i64 = db
        .query_row(
            "SELECT id FROM revisions WHERE scope_id=8 AND position=0",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let mut d = input(1);
    d.revision = Some(rev);
    delivery::record(&db, 1, 5, &d).unwrap();
    assert_eq!(
        db.query_row("SELECT count(*) FROM revisions", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    assert_eq!(scopes::list(&db, 1).unwrap()[0].original, "Ajuste original");
    db.execute(
        "INSERT INTO scope_items VALUES(1,8,1,5,'revision',?,1)",
        params!["Posterior"],
    )
    .unwrap();
    assert_eq!(
        db.query_row("SELECT count(*) FROM revisions", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}
#[test]
fn invalid_restore_never_activates_partial_database() {
    let temp = tempfile::TempDir::new().unwrap();
    let wrong = temp.path().join("otra.sqlite3");
    fs::write(&wrong, b"ficticio").unwrap();
    assert!(upgrade::prepare(temp.path(), Some(&wrong)).is_err());
    assert!(!temp.path().join(upgrade::ACTIVE).exists());
    assert_eq!(fs::read(&wrong).unwrap(), b"ficticio");
}
#[test]
fn native_state_survives_full_process_restart() {
    // A child writes through production services; a separate process reopens and reads.
    let temp = tempfile::TempDir::new().unwrap();
    legacy(&temp.path().join("anterior.sqlite3"));
    for phase in ["write", "read"] {
        let output = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "tests_delivery::restart_worker",
                "--ignored",
                "--nocapture",
            ])
            .env("CW_FIXTURE", temp.path())
            .env("CW_PHASE", phase)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}
#[test]
#[ignore = "worker invoked in two child processes by native_state_survives_full_process_restart"]
fn restart_worker() {
    let base = PathBuf::from(std::env::var_os("CW_FIXTURE").expect("requires test harness"));
    let write = std::env::var("CW_PHASE").unwrap() == "write";
    let source = base.join("anterior.sqlite3");
    let path = upgrade::prepare(&base, write.then_some(source.as_path())).unwrap();
    let lab = Lab {
        environment: crate::workspace_roots::Environment::Laboratory,
        arena: base.join("Laboratorio"),
        db: path,
        scan: Default::default(),
    };
    let db = store::connect(&lab.db).unwrap();
    if write {
        delivery::policy(&db, 1, 5, Decision::Protected, true).unwrap();
        let r = recovery::add(&lab, 1, 5, "Recuperación", None).unwrap();
        let mut d = input(1);
        d.revision = Some(r);
        let id = delivery::record(&db, 1, 5, &d).unwrap();
        delivery::verify(&db, 1, 5, id, "Comprobado").unwrap();
        delivery::record(&db, 1, 5, &input(2)).unwrap();
    } else {
        let state = delivery::detail(&lab, 1, 5).unwrap();
        assert_eq!(state.deliveries.len(), 2);
        assert_eq!(state.revisions.len(), 2);
        assert_eq!(
            state.deliveries[1].verification.as_deref(),
            Some("Comprobado")
        );
        assert!(state.policy.protected);
        assert_eq!(state.deliveries[1].revision, Some(state.revisions[0].id));
        assert_eq!(scopes::list(&db, 1).unwrap().len(), 1);
    }
}

#[test]
fn migrates_conflicts_and_reads_independent_badges_after_restart() {
    let temp = tempfile::tempdir().unwrap();
    let old = temp.path().join("workspace-v3.sqlite3");
    legacy(&old);
    let db = store::connect(&old).unwrap();
    db.execute_batch(include_str!("../sql/v3.sql")).unwrap();
    db.execute_batch("UPDATE jobs SET finished=1,keep_local=1,review_cleanup=1")
        .unwrap();
    drop(db);
    let original = fs::read(&old).unwrap();
    assert_eq!(upgrade::legacy(temp.path()).unwrap(), Some(old.clone()));
    let path = upgrade::prepare(temp.path(), Some(&old)).unwrap();
    let db = store::connect(&path).unwrap();
    let initial = store::jobs(&db, 1).unwrap().remove(0);
    assert_eq!(
        (initial.production.as_str(), initial.retention.as_str()),
        ("finished", "conflict")
    );
    assert!(store::update_state(&db, 2, 5, "retention", "keep").is_err());
    store::update_state(&db, 1, 5, "retention", "protect").unwrap();
    store::update_state(&db, 1, 5, "production", "waiting").unwrap();
    let mut current = input(1);
    current.revision = initial.current_revision;
    let id = delivery::record(&db, 1, 5, &current).unwrap();
    assert_eq!(store::jobs(&db, 1).unwrap()[0].delivery, "delivered");
    delivery::verify(&db, 1, 5, id, "").unwrap();
    drop(db);
    let active = upgrade::prepare(temp.path(), None).unwrap();
    let db = store::connect(&active).unwrap();
    let job = store::jobs(&db, 1).unwrap().remove(0);
    assert_eq!(
        (
            job.production.as_str(),
            job.retention.as_str(),
            job.delivery.as_str()
        ),
        ("waiting", "protect", "verified")
    );
    assert_eq!(fs::read(&old).unwrap(), original);
    let backup = fs::read_dir(temp.path())
        .unwrap()
        .flatten()
        .find(|e| e.file_name().to_string_lossy().starts_with("respaldo-"))
        .unwrap();
    let backup = store::connect(&backup.path()).unwrap();
    assert_eq!(
        backup
            .query_row(
                "SELECT finished+keep_local+review_cleanup FROM jobs",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        3
    );
}
#[test]
fn locked_import_can_retry_without_activating_empty_spaces() {
    let temp = tempfile::tempdir().unwrap();
    let old = temp.path().join("workspace.sqlite3");
    legacy(&old);
    let db = store::connect(&old).unwrap();
    db.execute_batch("BEGIN EXCLUSIVE").unwrap();
    assert!(upgrade::prepare(temp.path(), Some(&old)).is_err());
    assert!(!temp.path().join(upgrade::ACTIVE).exists());
    db.execute_batch("ROLLBACK").unwrap();
    let path = upgrade::prepare(temp.path(), Some(&old)).unwrap();
    assert_eq!(
        store::clients(&store::connect(&path).unwrap()).unwrap()[0].name,
        "Estudio"
    );
}
#[test]
fn availability_distinguishes_ordinary_missing_and_uncheckable_paths() {
    let temp = tempfile::tempdir().unwrap();
    fs::create_dir(temp.path().join("Real")).unwrap();
    assert_eq!(fsops::availability(temp.path(), &["Real"]), "available");
    assert_eq!(fsops::availability(temp.path(), &["Ausente"]), "missing");
    assert_eq!(fsops::availability(temp.path(), &[".."]), "unknown");
}

#[test]
fn folder_check_is_persisted_without_recreating_missing_folder_or_database() {
    let (_temp, lab, client) = tests::fixture();
    let db = store::connect(&lab.db).unwrap();
    let j = job(&db, client, "Muestra");
    lab.provision(j).unwrap();
    let path = lab.folders(j).unwrap()[3].path.clone();
    fs::remove_dir(&path).unwrap();
    assert!(inspect_folder(&lab, client + 1, j).is_err());
    inspect_folder(&lab, client, j).unwrap();
    drop(db);
    let row = store::jobs(&store::connect(&lab.db).unwrap(), client)
        .unwrap()
        .remove(0);
    assert_eq!(row.availability, "missing");
    assert!(row.checked_at.is_some());
    assert_eq!(row.folder.as_deref(), Some("Muestra"));
    assert!(!path.exists());
    let absent = lab.db.with_extension("absent");
    assert!(store::connect(&absent).is_err());
    assert!(!absent.exists());
}

#[test]
fn v4_upgrade_preserves_paths_links_and_recoverable_records() {
    let temp = tempfile::tempdir().unwrap();
    let old = temp.path().join("workspace-v4.sqlite3");
    legacy(&old);
    let db = store::connect(&old).unwrap();
    db.execute_batch(include_str!("../sql/v3.sql")).unwrap();
    db.execute_batch(include_str!("../sql/v4.sql")).unwrap();
    let mut first = input(1);
    first.url = Some("https://example.invalid/previa".into());
    let id = delivery::record(&db, 1, 5, &first).unwrap();
    let latest = delivery::record(&db, 1, 5, &input(2)).unwrap();
    delivery::verify(&db, 1, 5, latest, "").unwrap();
    drop(db);
    let bytes = fs::read(&old).unwrap();
    assert_eq!(upgrade::legacy(temp.path()).unwrap(), Some(old.clone()));
    let path = upgrade::prepare(temp.path(), Some(&old)).unwrap();
    let mut db = store::connect(&path).unwrap();
    let row = store::jobs(&db, 1).unwrap().remove(0);
    assert!(!row.unverified);
    assert_eq!(row.delivery, "none");
    assert_eq!(row.historical_delivery.as_deref(), Some("verified"));
    assert_eq!(row.link_id, Some(id));
    assert_eq!(row.scopes, "8");
    admin::change(&mut db, 1, 5, "removed").unwrap();
    admin::change(&mut db, 1, 5, "current").unwrap();
    admin::change(&mut db, 1, 5, "archived").unwrap();
    admin::change(&mut db, 1, 5, "current").unwrap();
    assert_eq!(
        delivery::registered_url(&db, 1, 5, id).unwrap(),
        "https://example.invalid/previa"
    );
    assert_eq!(fs::read(&old).unwrap(), bytes);
    assert_eq!(upgrade::prepare(temp.path(), None).unwrap(), path);
}
#[test]
fn administrative_edit_and_retirement_preserve_original_folder() {
    let (_t, lab, c) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    assert!(fsops::name("nuevo encargo ").is_err());
    for typed in ["nuevo encargo", " nuevo encargo ", "nuevo encargo\u{a0}"] {
        assert_eq!(fsops::input_name(typed).unwrap(), "nuevo encargo");
    }
    assert!(fsops::input_name(" ../nuevo encargo ").is_err());
    let id = job(&db, c, fsops::input_name("nuevo encargo ").unwrap());
    admin::edit(&db, c, id, "Nombre administrativo: A", Some(2), "Muestra").unwrap();
    lab.provision(id).unwrap();
    let folder = lab.folders(id).unwrap()[3].path.clone();
    assert_eq!(folder.file_name().unwrap(), "nuevo encargo");
    let file = folder.join("testigo");
    fs::write(&file, b"muestra").unwrap();
    for state in ["archived", "current", "removed", "current"] {
        admin::change(&mut db, c, id, state).unwrap();
        assert_eq!(store::jobs(&db, c).unwrap()[0].lifecycle, state);
    }
    assert!(admin::edit(&db, c + 1, id, "Otro", None, "").is_err());
    assert_eq!(fs::read(file).unwrap(), b"muestra");
    let row = store::jobs(&store::connect(&lab.db).unwrap(), c)
        .unwrap()
        .remove(0);
    assert_eq!(row.priority, Some(2));
    assert_eq!(row.admin_notes, "Muestra");
}
#[test]
fn scope_additions_preserve_history_isolation_and_retry_identity() {
    let (_t, lab, c) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let old = job(&db, c, "Antiguo");
    let token = "00000000-0000-0000-0000-000000000001";
    let items = [scopes::Draft {
        title: "Otra vista".into(),
        priority: None,
        kind: "linked".into(),
        job: Some(old),
        folder: false,
    }];
    let (scope, folders) = scopes::save(
        &mut db,
        c,
        token,
        "Texto original",
        &items,
        chrono::Local::now(),
    )
    .unwrap();
    assert!(folders.is_empty());
    let j = job(&db, c, "Otro");
    scopes::append(
        &mut db,
        c,
        scope,
        j,
        true,
        Some(scopes::RevisionBrief {
            title: "Ajustar portada".into(),
            priority: Some(3),
        }),
    )
    .unwrap();
    assert!(scopes::append(&mut db, c, scope, j, false, None).is_err());
    let new = scopes::Addition {
        relation: None,
        name: "Nuevo".into(),
        folder: false,
        token: token.into(),
    };
    let new_id = scopes::create_in_scope(&mut db, c, Some(scope), &new).unwrap();
    assert_eq!(
        scopes::create_in_scope(&mut db, c, Some(scope), &new).unwrap(),
        new_id
    );
    let other = store::add_client(&db, "Cliente B", "Demo2").unwrap();
    assert!(scopes::create_in_scope(&mut db, other, Some(scope), &new).is_err());
    assert!(store::jobs(&db, other).unwrap().is_empty());
    assert_eq!(
        scopes::save(
            &mut db,
            c,
            token,
            "Texto original",
            &items,
            chrono::Local::now()
        )
        .unwrap()
        .0,
        scope
    );
    let history = scopes::list(&db, c).unwrap().remove(0);
    assert_eq!(history.original, "Texto original");
    assert_eq!(history.items.len(), 3);
    assert_eq!(history.items[0].kind, "linked");
    assert!(history.items[1].added_at.is_some());
    assert_eq!(history.items[2].kind, "new");
    let rev = delivery::detail(&lab, c, j).unwrap().revisions.remove(0);
    assert_eq!(rev.title, "Ajustar portada");
    assert_eq!(history.items[1].priority, Some(3));
    assert_eq!(Some(rev.created), history.items[1].added_at);
}

#[test]
fn migrate_v5_and_reopen_with_scoped_revision_and_independent_closure() {
    let temp = tempfile::tempdir().unwrap();
    let old = temp.path().join("workspace-v5.sqlite3");
    legacy(&old);
    let db = store::connect(&old).unwrap();
    for migration in [
        include_str!("../sql/v3.sql"),
        include_str!("../sql/v4.sql"),
        include_str!("../sql/v5.sql"),
    ] {
        db.execute_batch(migration).unwrap();
    }
    let mut prior = input(1);
    prior.url = Some("https://example.invalid/historico".into());
    prior.revision = Some(
        db.query_row("SELECT id FROM revisions", [], |r| r.get(0))
            .unwrap(),
    );
    let previous = delivery::record(&db, 1, 5, &prior).unwrap();
    delivery::verify(&db, 1, 5, previous, "").unwrap();
    store::update_state(&db, 1, 5, "production", "finished").unwrap();
    drop(db);
    let bytes = fs::read(&old).unwrap();
    let path = upgrade::prepare(temp.path(), Some(&old)).unwrap();
    let mut db = store::connect(&path).unwrap();
    let old_job = store::jobs(&db, 1).unwrap().remove(0);
    assert_eq!(
        (old_job.production.as_str(), old_job.delivery.as_str()),
        ("finished", "verified")
    );
    let draft = scopes::Draft {
        title: "Actualizar otoño".into(),
        priority: Some(2),
        kind: "revision".into(),
        job: Some(5),
        folder: false,
    };
    let (_, folders) = scopes::save(
        &mut db,
        1,
        "00000000-0000-4000-8000-000000000007",
        "Cambios del día",
        &[draft],
        chrono::Local::now(),
    )
    .unwrap();
    assert!(folders.is_empty());
    let row = store::jobs(&db, 1).unwrap().remove(0);
    assert_eq!(row.production, "pending");
    assert_eq!(row.delivery, "none");
    assert_eq!(row.priority, Some(2));
    assert_ne!(row.current_revision, old_job.current_revision);
    assert_eq!(row.link_id, Some(previous));
    assert_eq!(row.historical_delivery.as_deref(), Some("verified"));
    let mut now = input(2);
    now.revision = row.current_revision;
    delivery::record(&db, 1, 5, &now).unwrap();
    store::update_state(&db, 1, 5, "close_rule", "delivered").unwrap();
    store::update_state(&db, 1, 5, "production", "finished").unwrap();
    admin::change(&mut db, 1, 5, "removed").unwrap();
    admin::change(&mut db, 1, 5, "current").unwrap();
    drop(db);
    let db = store::connect(&path).unwrap();
    let readback = store::jobs(&db, 1).unwrap().remove(0);
    assert_eq!(readback.close_rule, "delivered");
    assert_eq!(readback.delivery, "delivered");
    assert!(readback.unverified);
    assert_eq!(readback.link_id, Some(previous));
    assert_eq!(scopes::list(&db, 1).unwrap().len(), 2);
    assert_eq!(fs::read(&old).unwrap(), bytes);
}

#[test]
fn related_job_details_preserve_history_and_actions_target_only_the_selected_job() {
    let (_tmp, lab, client) = tests::fixture();
    let mut db = store::connect(&lab.db).unwrap();
    let now = chrono::Local::now();
    let draft = |title: &str, kind: &str, source| scopes::Draft {
        title: title.into(),
        priority: Some(2),
        kind: kind.into(),
        job: source,
        folder: true,
    };
    let (scope, ids) = scopes::save(
        &mut db,
        client,
        &input(1).token,
        "Brief ficticio",
        &[draft("Original A", "new", None)],
        now,
    )
    .unwrap();
    let a = ids[0];
    let revision = recovery::add(&lab, client, a, "Revisión histórica", None).unwrap();
    let mut first = input(4);
    first.revision = Some(revision);
    first.url = Some("https://example.invalid/original".into());
    let first_id = delivery::record(&db, client, a, &first).unwrap();
    delivery::verify(&db, client, a, first_id, "Original comprobado").unwrap();
    store::update_state(&db, client, a, "production", "finished").unwrap();

    let (_, ids) = scopes::save(
        &mut db,
        client,
        &input(2).token,
        "Ajuste ficticio",
        &[draft("Ajuste B", "adjustment", Some(a))],
        now,
    )
    .unwrap();
    let b = ids[0];
    let (_, ids) = scopes::save(
        &mut db,
        client,
        &input(3).token,
        "Derivado ficticio",
        &[draft("Derivado C", "based_on", Some(b))],
        now,
    )
    .unwrap();
    let c = ids[0];
    for id in [a, b, c] {
        lab.provision(id).unwrap();
    }
    let mut second = input(5);
    second.url = Some("https://example.invalid/ajuste".into());
    let second_id = delivery::record(&db, client, b, &second).unwrap();
    let witness = lab.folders(b).unwrap()[3].path.join("testigo.txt");
    fs::write(&witness, "muestra").unwrap();

    // The automatic folder check already persists observation metadata in 0.4.3.
    // Compare every other field of the business records before and after navigation.
    let snapshot = |db: &rusqlite::Connection| {
        [
            "clients",
            "jobs",
            "scopes",
            "scope_items",
            "scope_origins",
            "job_relations",
            "revisions",
            "deliveries",
            "verifications",
        ]
        .map(|table| {
            let mut stmt = db
                .prepare(&format!("SELECT * FROM {table} ORDER BY rowid"))
                .unwrap();
            let columns: Vec<_> = stmt
                .column_names()
                .iter()
                .enumerate()
                .filter(|(_, name)| !matches!(**name, "availability" | "checked_at"))
                .map(|(i, _)| i)
                .collect();
            stmt.query_map([], |row| {
                columns
                    .iter()
                    .map(|&i| row.get::<_, rusqlite::types::Value>(i))
                    .collect::<rusqlite::Result<Vec<_>>>()
            })
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap()
        })
    };
    let before = snapshot(&db);
    for _ in 0..10 {
        for (id, deliveries) in [(c, 0), (b, 1), (a, 1), (b, 1), (c, 0)] {
            inspect_folder(&lab, client, id).unwrap();
            let detail = delivery::detail(&lab, client, id).unwrap();
            assert_eq!(detail.deliveries.len(), deliveries);
            assert_eq!(detail.revisions.len(), usize::from(id == a));
            assert!(detail.original.as_deref().unwrap().ends_with(match id {
                id if id == a => "Original A",
                id if id == b => "Ajuste B",
                _ => "Derivado C",
            }));
            assert_eq!(scopes::list(&db, client).unwrap().last().unwrap().id, scope);
            let rows = store::jobs(&db, client).unwrap();
            assert_eq!(rows[0].source_id, Some(b));
            assert_eq!(rows[1].source_id, Some(a));
            assert_eq!(rows[2].source_id, None);
        }
    }
    assert_eq!(snapshot(&store::connect(&lab.db).unwrap()), before);
    assert_eq!(
        delivery::registered_url(&db, client, a, first_id).unwrap(),
        first.url.unwrap()
    );
    assert_eq!(
        delivery::registered_url(&db, client, b, second_id).unwrap(),
        second.url.unwrap()
    );
    assert!(delivery::registered_url(&db, client, c, second_id).is_err());
    admin::edit(&db, client, b, "Ajuste B editado", Some(7), "Solo B").unwrap();
    admin::change(&mut db, client, b, "archived").unwrap();
    assert_eq!(store::jobs(&db, client).unwrap()[1].lifecycle, "archived");
    admin::change(&mut db, client, b, "current").unwrap();
    let after = snapshot(&db);
    assert_eq!(after[0], before[0]);
    assert_eq!(after[1][0], before[1][0]);
    assert_ne!(after[1][1], before[1][1]);
    assert_eq!(after[1][2], before[1][2]);
    assert_eq!(after[2..], before[2..]);
    let rows = store::jobs(&db, client).unwrap();
    assert_eq!(rows[1].priority, Some(7));
    assert_eq!(rows[1].lifecycle, "current");
    assert_eq!(rows[1].folder.as_deref(), Some("Ajuste B"));
    assert_eq!(fs::read_to_string(witness).unwrap(), "muestra");
}

#[test]
#[ignore = "medición controlada de inicialización local"]
fn bench_startup_sample() {
    for _ in 0..3 {
        let tmp = tempfile::tempdir().unwrap();
        let start = std::time::Instant::now();
        let path = upgrade::prepare(tmp.path(), None).unwrap();
        let created = start.elapsed();
        let open = std::time::Instant::now();
        let (ready, clients) = upgrade::prepare_workspace(tmp.path(), None).unwrap();
        assert_eq!(path, ready);
        assert!(clients.is_empty());
        eprintln!("new_ms={} ordinary_us={}", created.as_millis(), open.elapsed().as_micros());
    }
}

use super::*;
use std::process::Command;
use tempfile::TempDir;

const STAMP: &str = "2025-02-02T10:00:00Z";
fn token(n: u32) -> String {
    format!("01234567-abcd-4000-8000-{n:012x}")
}
fn lab(base: &Path) -> Lab {
    Lab {
        db: base.join("sample.sqlite3"),
        environment: crate::workspace_roots::Environment::Laboratory,
        arena: base.join("CW-Laboratorio"),
        scan: Default::default(),
    }
}
fn fixture() -> (TempDir, Lab) {
    let tmp = tempfile::Builder::new()
        .prefix("CW-G3B-")
        .tempdir()
        .unwrap();
    let lab = lab(tmp.path());
    store::init(&lab.db).unwrap();
    let db = store::connect(&lab.db).unwrap();
    db.execute_batch("INSERT INTO clients VALUES(1,'Taller ficticio','Demo'),(2,'Otro ficticio','Otro');
        INSERT INTO jobs(id,client_id,day,name,folder,status,production,retention)
        VALUES(1,1,'01-01-25','Portada','Portada','ready','finished','review'),
        (2,2,'01-01-25','Cartel','Cartel','ready','finished','review');
        INSERT INTO deliveries(client_id,job_id,delivered_on,medium,url,notes,token) VALUES
        (1,1,'2025-01-01','Otro','https://example.invalid/p','','a'),
        (2,2,'2025-01-01','Otro','https://example.invalid/c','','b');
        INSERT INTO verifications VALUES(1,'2025-02-01T12:00:00Z','ficticio'),(2,'2025-02-01T12:00:00Z','ficticio');").unwrap();
    for (client, name) in [(1, "Portada"), (2, "Cartel")] {
        db.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk,newest,digest) VALUES(?,?,?,'Disponible','',1,?)",
            params![client,format!("01-01-25\\{name}"),STAMP,"a".repeat(64)]).unwrap();
    }
    (tmp, lab)
}
fn reading() -> Reading {
    Reading {
        parents: vec![(7, 1), (7, 2)],
        leaf: Some(((7, 3), "a".repeat(64))),
        checks: LocalChecks {
            local_fixed_ntfs: true,
            sync_excluded: true,
            reparse_excluded: true,
            hardlinks_excluded: true,
            complete_stable_scan: true,
        },
    }
}
fn model(lab: &Lab) -> Simulator {
    let mut readings = HashMap::new();
    readings.insert(lab.arena.join(r"Demo\01-01-25\Portada"), Ok(reading()));
    readings.insert(
        lab.arena.join(r"Otro\01-01-25\Cartel"),
        Ok(Reading {
            parents: vec![(8, 1), (8, 2)],
            leaf: Some(((8, 3), "a".repeat(64))),
            ..reading()
        }),
    );
    Simulator {
        readings,
        fail_selection: false,
        requests: vec![],
    }
}
fn target(id: i64) -> Target {
    Target {
        client: id,
        job: id,
        revision: None,
        folder: id,
        checked: STAMP.into(),
    }
}
fn kinds(lab: &Lab, id: &str) -> Vec<String> {
    history(&store::connect(&lab.db).unwrap(), 1, 1, id)
        .unwrap()
        .into_iter()
        .map(|e| e.kind)
        .collect()
}
fn worker(tmp: &TempDir, case: &str, n: u32) -> Command {
    let mut command = Command::new(std::env::current_exe().unwrap());
    command
        .args([
            "--ignored",
            "--exact",
            "inventory::assistance::tests::process_worker",
            "--nocapture",
        ])
        .env("CW_G3B_CASE", case)
        .env("CW_G3B_TOKEN", n.to_string())
        .current_dir(tmp.path());
    command
}
fn child(tmp: &TempDir, case: &str, n: u32) -> std::process::Output {
    worker(tmp, case, n).output().unwrap()
}
#[test]
#[ignore = "Auxiliar del ensayo entre procesos con una base temporal ficticia"]
fn process_worker() {
    let Ok(case) = std::env::var("CW_G3B_CASE") else {
        return;
    };
    let base = std::env::current_dir().unwrap();
    assert_eq!(
        base.parent().unwrap().canonicalize().unwrap(),
        std::env::temp_dir().canonicalize().unwrap()
    );
    assert!(base
        .file_name()
        .unwrap()
        .to_str()
        .unwrap()
        .starts_with("CW-G3B-"));
    let _held = Dir::pin_app_data(&base).unwrap();
    let lab = lab(&base);
    let mut sim = model(&lab);
    let a = prepare(&lab, &target(1), &sim).unwrap();
    let n = std::env::var("CW_G3B_TOKEN").unwrap().parse().unwrap();
    let id = token(n);
    if case == "race" {
        use std::io::{Read, Write};
        println!("ready-for-confirmation");
        std::io::stdout().flush().unwrap();
        std::io::stdin().read_exact(&mut [0u8; 1]).unwrap();
        if let Err(reason) = confirm(&lab, &id, &a, &mut sim) {
            assert!(reason.contains("propietaria sigue activa"), "{reason}");
        }
        println!("simulated-calls={}", sim.requests.len());
        return;
    }
    if case == "contender" {
        assert!(reserve(&lab, &id, &a, &sim).unwrap().is_none());
        assert!(reserve(&lab, &token(n + 500), &a, &sim).is_err());
        assert!(observe(&lab, 1, 1, &id, &sim).is_err());
        assert!(acknowledge_finished(&lab, 1, 1, &id, 1).is_err());
        assert!(sim.requests.is_empty());
        return;
    }
    if case == "before" {
        std::process::exit(37);
    }
    let fresh = reserve(&lab, &id, &a, &sim).unwrap().unwrap();
    if case == "reserved" {
        std::process::exit(37);
    }
    fresh
        .dispatch_inner(&mut sim, || {
            // Independent witness of the simulated handoff, outside the SQL transaction.
            fs::write(base.join("simulated-selection"), b"one").unwrap();
            if case == "before_return" {
                std::process::exit(37);
            }
        })
        .unwrap();
    assert_eq!(case, "returned");
    std::process::exit(37);
}

#[test]
fn simultaneous_fresh_confirmations_dispatch_once() {
    use std::io::{BufRead, BufReader, Write};
    use std::process::Stdio;
    let (tmp, lab) = fixture();
    let mut children = Vec::new();
    for _ in 0..2 {
        let mut process = worker(&tmp, "race", 620)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut output = BufReader::new(process.stdout.take().unwrap());
        loop {
            let mut line = String::new();
            assert_ne!(output.read_line(&mut line).unwrap(), 0);
            if line.contains("ready-for-confirmation") {
                break;
            }
        }
        children.push((process, output));
    }
    for (process, _) in &mut children {
        process.stdin.take().unwrap().write_all(b"1").unwrap();
    }
    let mut calls = 0;
    for (mut process, output) in children {
        calls += output
            .lines()
            .map(|line| line.unwrap())
            .filter(|line| line.contains("simulated-calls=1"))
            .count();
        assert!(process.wait().unwrap().success());
    }
    assert_eq!(calls, 1);
    assert_eq!(kinds(&lab, &token(620)), ["reserved", "started"]);
}

#[test]
fn crashes_reconcile_by_query_without_another_selection() {
    for (i, phase) in ["before", "reserved", "before_return", "returned"]
        .into_iter()
        .enumerate()
    {
        let (tmp, lab) = fixture();
        let n = 100 + i as u32;
        let id = token(n);
        let out = child(&tmp, phase, n);
        assert_eq!(
            out.status.code(),
            Some(37),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        let db = store::connect(&lab.db).unwrap();
        let ids = pending(&db, 1).unwrap();
        assert_eq!(
            tmp.path().join("simulated-selection").exists(),
            matches!(phase, "before_return" | "returned")
        );
        if phase == "before" {
            assert!(ids.is_empty());
            continue;
        }
        assert_eq!(ids, [id.as_str()]);
        let mut sim = model(&lab);
        let a = prepare(&lab, &target(1), &sim).unwrap();
        let result = confirm(&lab, &id, &a, &mut sim).unwrap();
        let events = result.events;
        assert!(sim.requests.is_empty());
        assert!(events[0].detail.contains("no confirmada"));
        assert!(!events[0].date.is_empty());
        assert_eq!(
            events.last().unwrap().kind,
            if phase == "returned" {
                "started"
            } else {
                "reserved"
            }
        );
        assert_eq!(observe(&lab, 1, 1, &id, &sim).unwrap(), "intact");
        assert_eq!(
            receipt(&db, 1, 1, &id).unwrap().opening,
            if phase == "returned" {
                Opening::StartedInSimulator
            } else {
                Opening::Unconfirmed
            }
        );
        assert_eq!(pending(&db, 1).unwrap(), [id]);
    }
}

#[test]
fn live_owner_excludes_other_processes_and_serializes_admin_handoff() {
    let (tmp, lab) = fixture();
    let mut sim = model(&lab);
    let a = prepare(&lab, &target(1), &sim).unwrap();
    let id = token(201);
    let fresh = reserve(&lab, &id, &a, &sim).unwrap().unwrap();
    let out = child(&tmp, "contender", 201);
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let db = store::connect(&lab.db).unwrap();
    db.busy_timeout(std::time::Duration::ZERO).unwrap();
    db.execute(
        "UPDATE jobs SET admin_notes='Otro cambio legítimo' WHERE client_id=2",
        [],
    )
    .unwrap();
    fresh
        .dispatch_inner(&mut sim, || {
            assert!(db
                .execute("UPDATE jobs SET retention='keep' WHERE id=1", [])
                .is_err());
        })
        .unwrap();
    assert_eq!(sim.requests, [a.path()]);
    db.execute("UPDATE jobs SET retention='keep' WHERE id=1", [])
        .unwrap();
    confirm(&lab, &id, &a, &mut sim).unwrap();
    assert_eq!(sim.requests.len(), 1);
    assert!(pending(&db, 2).unwrap().is_empty());
    assert!(history(&db, 2, 1, &id).is_err());
    assert!(history(&db, 1, 2, &id).is_err());
    let mut altered = a.clone();
    altered.target.revision = Some(99);
    assert!(reserve(&lab, &id, &altered, &sim).is_err());
}

#[test]
fn altered_context_blocks_before_reservation_and_at_handoff() {
    for (i, sql) in [
        "UPDATE storage_paths SET checked='otra observación' WHERE id=1",
        "UPDATE storage_paths SET permanent=1 WHERE id=1",
        "UPDATE jobs SET retention='keep' WHERE id=1",
        "UPDATE jobs SET production='active' WHERE id=1",
        "INSERT INTO revisions(client_id,job_id,title,created) VALUES(1,1,'Revisión','2025-02-03')",
        "UPDATE deliveries SET url='https://example.invalid/otro' WHERE id=1",
        "DELETE FROM verifications WHERE delivery_id=1",
    ]
    .into_iter()
    .enumerate()
    {
        let (_tmp, lab) = fixture();
        let mut sim = model(&lab);
        let t = target(1);
        let a = prepare(&lab, &t, &sim).unwrap();
        let id = token(220 + i as u32);
        let fresh = reserve(&lab, &id, &a, &sim).unwrap().unwrap();
        let db = store::connect(&lab.db).unwrap();
        db.execute(sql, []).unwrap();
        assert!(fresh.dispatch(&mut sim).is_err());
        assert_eq!(kinds(&lab, &id), ["reserved", "blocked"]);
        assert!(reserve(&lab, &token(250 + i as u32), &a, &sim).is_err());
        assert!(sim.requests.is_empty());
    }
}

#[test]
fn observations_use_original_parent_object_digest_and_same_attempt() {
    let (tmp, lab) = fixture();
    let db = store::connect(&lab.db).unwrap();
    db.execute_batch(
        "INSERT INTO jobs(id,client_id,day,name,status) VALUES(3,1,'01-02-25','Derivado','none');
        INSERT INTO job_relations(client_id,job_id,source_id,kind) VALUES(1,3,1,'based_on');
        INSERT INTO scopes VALUES(1,1,'demo','Brief ficticio','2025-01-01');
        INSERT INTO scope_items VALUES(1,1,0,1,'new','Original',1),(1,1,1,3,'revision','Ajuste',2);
        UPDATE scope_memberships SET ended_at='2025-02-02' WHERE job_id=1;
        INSERT INTO scope_memberships(client_id,job_id,scope_id,started_at,provenance,inferred)
        VALUES(1,1,1,'2025-02-03','administrative',0);",
    )
    .unwrap();
    let before = tmp.path().join("antes.sqlite3");
    db.execute("VACUUM INTO ?", [before.to_str().unwrap()])
        .unwrap();
    let mut sim = model(&lab);
    let a = prepare(&lab, &target(1), &sim).unwrap();
    let path = a.path();
    let id = token(310);
    confirm(&lab, &id, &a, &mut sim).unwrap();
    for (item, expected) in [
        (Ok(reading()), "intact"),
        (
            Ok(Reading {
                parents: vec![(9, 1), (7, 2)],
                leaf: None,
                ..reading()
            }),
            "uncertain",
        ),
        (Err("Permiso denegado simulado.".into()), "uncertain"),
        (
            Ok(Reading {
                leaf: None,
                ..reading()
            }),
            "absent",
        ),
        (
            Ok(Reading {
                leaf: Some(((7, 99), "a".repeat(64))),
                ..reading()
            }),
            "modified",
        ),
        (
            Ok(Reading {
                leaf: Some(((7, 3), "b".repeat(64))),
                ..reading()
            }),
            "modified",
        ),
        (Ok(reading()), "restored"),
    ] {
        sim.readings.insert(path.clone(), item);
        assert_eq!(observe(&lab, 1, 1, &id, &sim).unwrap(), expected);
    }
    let events = history(&db, 1, 1, &id).unwrap();
    assert!(reserve(&lab, &token(311), &a, &sim).is_err());
    assert!(acknowledge_finished(&lab, 1, 1, &id, events[2].id).is_err());
    acknowledge_finished(&lab, 1, 1, &id, events.last().unwrap().id).unwrap();
    let anew = prepare(&lab, &target(1), &sim).unwrap();
    confirm(&lab, &token(311), &anew, &mut sim).unwrap();
    assert_eq!(observe(&lab, 1, 1, &token(311), &sim).unwrap(), "intact");
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM storage_paths WHERE retired_at IS NOT NULL",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
    assert_eq!(
        db.query_row("SELECT count(*) FROM cleanup_history", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    for sql in [
        "UPDATE assistance_attempts SET digest='alterada'",
        "DELETE FROM assistance_attempts",
        "UPDATE assistance_events SET detail='alterado'",
        "DELETE FROM assistance_events",
        "INSERT OR REPLACE INTO assistance_events SELECT * FROM assistance_events LIMIT 1",
    ] {
        assert!(db.execute(sql, []).is_err());
    }
    db.execute("ATTACH DATABASE ? AS prior", [before.to_str().unwrap()])
        .unwrap();
    let mut tables = db
        .prepare(
            "SELECT name FROM prior.sqlite_master WHERE type IN ('view','table')
        AND name NOT IN ('assistance_attempts','assistance_events') AND name NOT LIKE 'sqlite_%'",
        )
        .unwrap();
    for table in tables.query_map([], |r| r.get::<_, String>(0)).unwrap() {
        let name = table.unwrap();
        let compare = format!(
            "SELECT EXISTS(SELECT * FROM prior.{name} EXCEPT SELECT * FROM main.{name})
            OR EXISTS(SELECT * FROM main.{name} EXCEPT SELECT * FROM prior.{name})"
        );
        assert!(
            !db.query_row(&compare, [], |r| r.get::<_, bool>(0)).unwrap(),
            "{name}"
        );
    }
}

#[test]
fn overlapping_objects_and_component_paths_are_exclusive() {
    let (_tmp, lab) = fixture();
    let mut sim = model(&lab);
    let a = prepare(&lab, &target(1), &sim).unwrap();
    let id = token(400);
    confirm(&lab, &id, &a, &mut sim).unwrap();
    let other_path = lab.arena.join(r"Otro\01-01-25\Cartel");
    // Distinct client and path, but the same object, or either side is an ancestor.
    for (parents, object) in [
        (vec![(8, 1), (8, 2)], (7, 3)),
        (vec![(7, 3), (8, 2)], (8, 3)),
        (vec![(8, 1), (8, 2)], (7, 2)),
    ] {
        sim.readings.insert(
            other_path.clone(),
            Ok(Reading {
                parents,
                leaf: Some((object, "a".repeat(64))),
                ..reading()
            }),
        );
        let b = prepare(&lab, &target(2), &sim).unwrap();
        assert!(reserve(&lab, &token(401), &b, &sim).is_err());
    }
    let db = store::connect(&lab.db).unwrap();
    // Exercise the database path guard independently of the simulated object IDs.
    let key = a.path().to_str().unwrap().to_uppercase();
    let insert="INSERT INTO assistance_attempts(request_id,client_id,job_id,folder_id,checked,relative,root_path,path_key,digest,ancestors,folder_identity,admin_evidence,security,confirmed_at)
        SELECT ?,2,2,2,checked,'01-01-25\\Cartel',root_path,?,digest,'[\"other root\"]','other leaf',admin_evidence,security,confirmed_at FROM assistance_attempts WHERE request_id=?";
    for p in [
        key.clone(),
        format!("{key}\\SUB"),
        key.rsplit_once('\\').unwrap().0.to_owned(),
    ] {
        assert!(db.execute(insert, params![token(402), p, id]).is_err());
    }
    assert_eq!(
        db.execute(insert, params![token(402), format!("{key} EXTRA"), id])
            .unwrap(),
        1
    );
    let mut forged = target(1);
    forged.client = 2;
    assert!(prepare(&lab, &forged, &sim).is_err());
    forged = target(1);
    forged.job = 2;
    assert!(prepare(&lab, &forged, &sim).is_err());
}

#[test]
fn dedicated_revision_and_local_security_are_revalidated() {
    let (_tmp, lab) = fixture();
    let db = store::connect(&lab.db).unwrap();
    db.execute_batch("INSERT INTO revisions(id,client_id,job_id,title,created,relative_folder)
        VALUES(17,1,1,'Ajuste ficticio','2025-01-02','01-02-25\\Ajuste');
        UPDATE jobs SET production='finished' WHERE id=1;
        INSERT INTO deliveries(id,client_id,job_id,revision_id,delivered_on,medium,notes,token)
        VALUES(3,1,1,17,'2025-01-03','Otro','','revision');
        INSERT INTO verifications VALUES(3,'2025-02-01T12:00:00Z','comprobada');
        INSERT INTO storage_paths(client_id,relative,checked,state,risk,newest,digest)
        SELECT 1,'01-02-25\\Ajuste',checked,state,risk,newest,digest FROM storage_paths WHERE id=1;").unwrap();
    let t = Target {
        folder: 3,
        revision: Some(17),
        ..target(1)
    };
    let path = lab.arena.join(r"Demo\01-02-25\Ajuste");
    let mut sim = model(&lab);
    sim.readings.insert(path.clone(), Ok(reading()));
    let a = prepare(&lab, &t, &sim).unwrap();
    let id = token(610);
    let fresh = reserve(&lab, &id, &a, &sim).unwrap().unwrap();
    for property in 0..6 {
        let mut r = reading();
        match property {
            0 => r.checks.local_fixed_ntfs = false,
            1 => r.checks.sync_excluded = false,
            2 => r.checks.reparse_excluded = false,
            3 => r.checks.hardlinks_excluded = false,
            4 => r.checks.complete_stable_scan = false,
            _ => r.leaf = Some(((7, 3), "b".repeat(64))),
        }
        sim.readings.insert(path.clone(), Ok(r));
        assert!(prepare(&lab, &t, &sim).is_err());
    }
    sim.readings.insert(
        path,
        Ok(Reading {
            leaf: Some(((7, 99), "a".repeat(64))),
            ..reading()
        }),
    );
    assert!(fresh.dispatch(&mut sim).is_err());
    assert_eq!(kinds(&lab, &id), ["reserved", "blocked"]);
    assert!(sim.requests.is_empty());
    assert_eq!(stored(&db, &id).unwrap().unwrap().target.revision, Some(17));
}

#[test]
fn rejected_simulated_selection_has_one_durable_return() {
    let (_tmp, lab) = fixture();
    let mut sim = model(&lab);
    sim.fail_selection = true;
    let a = prepare(&lab, &target(1), &sim).unwrap();
    let id = token(500);
    assert!(confirm(&lab, &id, &a, &mut sim).is_err());
    assert_eq!(kinds(&lab, &id), ["reserved", "open_error"]);
    confirm(&lab, &id, &a, &mut sim).unwrap();
    assert_eq!(sim.requests.len(), 1);
}

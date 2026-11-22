use super::*;
use std::{fs, path::Path};
use tempfile::TempDir;

pub(super) fn fixture() -> (TempDir, Lab, i64) {
    let temp = TempDir::new().unwrap();
    let arena = temp.path().join("Laboratorio");
    fs::create_dir(&arena).unwrap();
    fs::create_dir(arena.join("Demo")).unwrap();
    let db = temp.path().join("test.sqlite3");
    store::init(&db).unwrap();
    let client = store::add_client(&store::connect(&db).unwrap(), "Estudio Bruma", "Demo").unwrap();
    (
        temp,
        Lab {
            arena,
            db,
            scan: Mutex::new(()),
        },
        client,
    )
}
#[test]
fn rejects_unsafe_windows_components() {
    for bad in [
        "",
        ".",
        "..",
        "../Brief",
        "A/B",
        r"A\B",
        "C:Notes",
        "CON",
        "lpt9",
        "nul.txt",
        "name.",
        "x ",
        " x",
        "BRIEF~1",
        "a\nb",
        "a*b",
        "a:b",
        r"\\host\share",
    ] {
        assert!(fsops::name(bad).is_err(), "{bad:?}");
    }
    assert!(fsops::name(&"a".repeat(73)).is_err());
    assert!(fsops::name("Cartel 04-A_v2").is_ok());
}
#[test]
fn selection_is_a_direct_child() {
    let arena = Path::new(r"C:\Test\Laboratorio");
    assert_eq!(fsops::selected(arena, &arena.join("Demo")).unwrap(), "Demo");
    for bad in [
        arena.to_owned(),
        arena.join("Demo").join("nested"),
        arena.join("..").join("Secrets"),
        PathBuf::from(r"D:\Demo"),
    ] {
        assert!(fsops::selected(arena, &bad).is_err());
    }
}
#[test]
fn distinct_registration_preserves_bytes_and_shares_day() {
    let (_temp, lab, client) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let register = |name| store::insert_job(&db, client, "11-20-26", name, true).unwrap();
    let first = register("Cartel");
    lab.provision(first).unwrap();
    let dir = lab.arena.join("Demo/11-20-26/Cartel");
    fs::write(dir.join("sentinel.bin"), [0, 127, 255]).unwrap();
    let second = register("cartel");
    assert_ne!(first, second);
    lab.provision(second).unwrap();
    assert_ne!(
        lab.folders(first).unwrap()[3].path,
        lab.folders(second).unwrap()[3].path
    );
    lab.provision(first).unwrap();
    lab.provision(register("Portada")).unwrap();
    assert_eq!(fs::read(dir.join("sentinel.bin")).unwrap(), [0, 127, 255]);
    assert_eq!(fs::read_dir(lab.arena.join("Demo")).unwrap().count(), 1);
    assert_eq!(store::jobs(&db, client).unwrap().len(), 3);
}
#[test]
fn collision_is_persisted_and_retry_uses_same_record() {
    let (_temp, lab, client) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let obstacle = lab.arena.join("Demo/11-20-26");
    fs::write(&obstacle, b"fixture").unwrap();
    let id = store::insert_job(&db, client, "11-20-26", "Cartel", true).unwrap();
    assert!(lab.provision(id).is_err());
    assert_eq!(fs::read(&obstacle).unwrap(), b"fixture");
    drop(db);
    assert_eq!(
        store::jobs(&store::connect(&lab.db).unwrap(), client).unwrap()[0].status,
        "error"
    );
    fs::remove_file(obstacle).unwrap(); // temporary test fixture only
    lab.provision(id).unwrap();
    let jobs = store::jobs(&store::connect(&lab.db).unwrap(), client).unwrap();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].status, "ready");
}
#[test]
fn scan_counts_nested_bytes_and_missing_folders_leave_history() {
    let (_temp, lab, client) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let id = store::insert_job(&db, client, "11-20-26", "Cartel", true).unwrap();
    lab.provision(id).unwrap();
    let paths = lab.folders(id).unwrap();
    let dir = &paths[3];
    let sub = dir.child("Bocetos", true).unwrap();
    fs::write(dir.path.join("a"), [0; 17]).unwrap();
    fs::write(sub.path.join("b"), [1; 25]).unwrap();
    let size = fsops::measure(dir).unwrap();
    assert_eq!((size.bytes, size.files, size.skipped), (42, 2, 0));
    drop(sub);
    drop(paths);
    fs::remove_dir_all(lab.arena.join("Demo")).unwrap(); // temporary test fixture only
    assert!(lab.folders(id).is_err());
    assert_eq!(store::jobs(&db, client).unwrap()[0].id, id);
}
#[test]
fn junction_is_never_followed() {
    // Both sides are fictional, owned by this temporary test.
    let (temp, lab, client) = fixture();
    let db = store::connect(&lab.db).unwrap();
    let job = store::insert_job(&db, client, "11-20-26", "Cartel", true).unwrap();
    lab.provision(job).unwrap();
    let outside = temp.path().join("OtherDemo");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("ignored"), [7; 16]).unwrap();
    let paths = lab.folders(job).unwrap();
    let junction = paths[3].path.join("Link");
    drop(paths);
    let result = Command::new("cmd.exe")
        .args(["/d", "/c", "mklink", "/J"])
        .arg(&junction)
        .arg(&outside)
        .status()
        .unwrap();
    assert!(result.success());
    let paths = lab.folders(job).unwrap();
    let report = storage_scan::measure(
        &paths[3],
        &std::sync::atomic::AtomicBool::new(false),
        &storage_scan::SyncRoots::default(),
    )
    .unwrap();
    assert_eq!((report.files, report.bytes, report.skipped), (0, 0, 1));
    let size = fsops::measure(&paths[3]).unwrap();
    assert_eq!((size.bytes, size.files, size.skipped), (0, 0, 1));
    assert!(paths[3].child("Link", true).is_err());
}

#[test]
#[ignore = "requires Windows permission to create a temporary directory symlink"]
fn inventory_skips_directory_symlink() {
    let tmp = tempfile::tempdir().unwrap();
    let local = tmp.path().join("local");
    let other = tmp.path().join("outside");
    fs::create_dir(&local).unwrap();
    fs::create_dir(&other).unwrap();
    fs::write(other.join("testigo"), b"fuera").unwrap();
    std::os::windows::fs::symlink_dir(&other, local.join("enlace")).unwrap();
    let m = storage_scan::measure(
        &Dir::pin(&local).unwrap(),
        &std::sync::atomic::AtomicBool::new(false),
        &storage_scan::SyncRoots::default(),
    )
    .unwrap();
    assert_eq!((m.files, m.bytes, m.skipped), (0, 0, 1));
}

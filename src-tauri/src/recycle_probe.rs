//! Native sharing checks for the generated fixture, independent of the Shell.
use super::*;
use std::process::Command;
use windows_sys::Win32::Foundation::ERROR_SHARING_VIOLATION;
use windows_sys::Win32::Storage::FileSystem::{
    DELETE, FILE_ADD_SUBDIRECTORY, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
    FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_WRITE_DATA,
};

#[test]
fn recycle_preflight_blocks_with_pins_held() {
    let temp = tempfile::Builder::new()
        .prefix("CW-Prueba-")
        .tempdir()
        .unwrap();
    let fixture = Fixture::new(temp.path()).unwrap();
    let roots = storage_scan::SyncRoots::default();
    let row = fixture.scan(&roots).unwrap();
    assert!(row.eligible, "{}", row.reason);

    // Start the second process only after every pin is open. Wait for it before releasing the pins.
    let pins = recovery::pins(&fixture.lab, "Demo", Path::new(&row.path)).unwrap();
    assert_eq!(
        storage_scan::identity(pins.last().unwrap().handle())
            .unwrap()
            .0,
        fixture.source_id
    );
    let child = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "inventory::recycle_lab::recycle_probe::probe_pins_in_child",
            "--ignored",
            "--nocapture",
        ])
        .env("CW046B_FIXTURE", temp.path().file_name().unwrap())
        .env(
            "CW046B_DAY",
            fixture.path.parent().unwrap().file_name().unwrap(),
        )
        .output()
        .unwrap();
    assert!(
        child.status.success() && String::from_utf8_lossy(&child.stdout).contains("1 passed"),
        "stdout: {}\nstderr: {}",
        String::from_utf8_lossy(&child.stdout),
        String::from_utf8_lossy(&child.stderr)
    );
    eprint!("{}", String::from_utf8_lossy(&child.stderr));
    drop(pins);

    for _ in 0..2 {
        let blocked = fixture
            .verify_and_block(Some((row.id, &row.checked)), &roots)
            .unwrap_err();
        assert!(blocked.starts_with(RECYCLE_BLOCKED), "{blocked}");
    }
    fixture.contents().unwrap();
    fixture.pin_backup().unwrap();
    let db = store::connect(&fixture.lab.db).unwrap();
    let events: i64 = db
        .query_row("SELECT count(*) FROM cleanup_history", [], |r| r.get(0))
        .unwrap();
    let blocks: i64 = db
        .query_row(
            "SELECT count(*) FROM cleanup_history WHERE result='Comprobación bloqueada'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!((events, blocks), (2, 2));
    assert!(list(&db, fixture.client)
        .unwrap()
        .iter()
        .all(|r| r.retired.is_none()));
}

#[test]
#[ignore = "Proceso hijo de recycle_preflight_blocks_with_pins_held"]
fn probe_pins_in_child() {
    let name = std::env::var("CW046B_FIXTURE").unwrap();
    let tail = name.strip_prefix("CW-Prueba-").unwrap();
    assert!(tail.len() == 6 && tail.bytes().all(|b| b.is_ascii_alphanumeric()));
    let day = std::env::var("CW046B_DAY").unwrap();
    assert!(date(&day));
    let parent = std::env::temp_dir()
        .join(&name)
        .join("Laboratorio")
        .join("Demo")
        .join(day);
    let leaf = parent.join(format!("Encargo terminado {name}"));
    for (path, access) in [
        (&leaf, DELETE),
        (&leaf, FILE_WRITE_DATA),
        (&parent, DELETE),
        (&parent, FILE_ADD_SUBDIRECTORY),
    ] {
        let code = fs::OpenOptions::new()
            .access_mode(access)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
            .open(path)
            .unwrap_err()
            .raw_os_error();
        assert_eq!(
            code,
            Some(ERROR_SHARING_VIOLATION as i32),
            "access {access:#X}"
        );
    }
    eprintln!("Segundo proceso: Win32 32 al pedir escritura o DELETE en la hoja, y al pedir DELETE o permiso de crear subdirectorios en la fecha.");
}

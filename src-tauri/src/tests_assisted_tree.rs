use super::*;
use windows_sys::Win32::{
    Foundation::ERROR_SHARING_VIOLATION,
    Storage::FileSystem::{
        DELETE, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE,
        FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_WRITE_DATA,
    },
};

// Request the prerequisite for a rename/replacement without moving the fixture.
fn assert_sharing_denied(path: &Path, access: u32) {
    let result = fs::OpenOptions::new()
        .access_mode(access)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path);
    assert_eq!(
        result.unwrap_err().raw_os_error(),
        Some(ERROR_SHARING_VIOLATION as i32),
        "{path:?}, access {access:#x}"
    );
}

#[test]
fn assisted_native_tree_pins_leave_new_entries_possible() {
    let tmp = tempfile::tempdir().unwrap();
    let f = Fixture::new(tmp.path()).unwrap();
    let db = store::connect(&f.lab.db).unwrap();
    // Establish an independent root handle before SQLite is given its name.
    let generated = tempfile::Builder::new()
        .prefix("Raiz-")
        .tempdir_in(&f.lab.arena)
        .unwrap();
    let anchor = Dir::pin(generated.path()).unwrap();
    let root_id = storage_scan::identity(anchor.handle()).unwrap().0;
    let root_name = generated.path().file_name().unwrap().to_str().unwrap();
    let client = store::add_client(&db, "Taller G3-C ficticio", root_name).unwrap();
    let job = store::insert_job(&db, client, "01-01-25", "Portada", true).unwrap();
    f.lab.provision(job).unwrap();
    let dirs = f.lab.folders(job).unwrap();
    let [_, root, parent, folder] = dirs.as_slice() else { panic!("Falta la jerarquía del laboratorio"); };
    assert_eq!(storage_scan::identity(root.handle()).unwrap().0, root_id);
    f.checked_volume(folder).unwrap();
    let other = tmp.path().join(root_name);
    fs::create_dir(&other).unwrap();
    assert_ne!(
        storage_scan::identity(Dir::pin(&other).unwrap().handle())
            .unwrap()
            .0,
        root_id
    );
    let neighbor = parent.path.join("Portada copia");
    fs::create_dir(&neighbor).unwrap();
    let nested = folder.child("Fuentes", true).unwrap();
    let backup = tmp.path().join("Copia independiente");
    fs::create_dir(&backup).unwrap();
    let originals = [folder.path.join("pieza.txt"), nested.path.join("nota.txt")];
    let mut held_files = Vec::new();
    for (path, bytes) in originals.iter().zip([b"pieza", b"notas"]) {
        fs::write(path, bytes).unwrap();
        fs::copy(path, backup.join(path.file_name().unwrap())).unwrap();
        let file = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(path)
            .unwrap();
        assert_eq!(storage_scan::identity(&file).unwrap().1, 1);
        held_files.push(file);
    }
    // The catalog is irrelevant to the sharing experiment. This observation
    // must never be used as an authorization to launch Explorer.
    let digest = || {
        storage_scan::evidence(
            &folder,
            &AtomicBool::new(false),
            &storage_scan::SyncRoots::default(),
        )
        .unwrap()
        .digest
        .expect("complete tree evidence")
    };
    let before = digest();
    let history = business_digest(&db).unwrap();
    with_shell_item(&folder.path, |item| {
        assert!(!item.is_null());
        assert_eq!(before, digest());
        // Exact PIDL has been resolved. Keep every handle alive until return.
        std::thread::scope(|scope| {
            scope
                .spawn(|| {
                    for dir in [&root, &parent, &folder, &nested] {
                        assert_sharing_denied(&dir.path, DELETE);
                    }
                    for path in &originals {
                        assert_sharing_denied(path, FILE_WRITE_DATA);
                        assert_sharing_denied(path, DELETE);
                    }
                    fs::File::create_new(folder.path.join("entrada nueva.txt")).unwrap();
                    fs::create_dir(nested.path.join("Nueva subcarpeta")).unwrap();
                })
                .join()
                .unwrap()
        });
        assert_ne!(before, digest());
        Ok(())
    })
    .unwrap();
    assert!(fs::read_dir(&neighbor).unwrap().next().is_none());
    for ((path, held), bytes) in originals.iter().zip(&held_files).zip([b"pieza", b"notas"]) {
        let copy = backup.join(path.file_name().unwrap());
        let id = storage_scan::identity(held).unwrap().0;
        assert!(diagnostic::matches(path, id, bytes).unwrap());
        assert_ne!(diagnostic::file_id(&copy).unwrap(), id);
        assert_eq!(fs::read(copy).unwrap(), bytes);
    }
    assert!(f.witness_ok().unwrap());
    assert_eq!(business_digest(&db).unwrap(), history);
}

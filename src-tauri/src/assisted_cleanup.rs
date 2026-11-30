use super::*;
use rusqlite::OptionalExtension;

pub(super) const STARTED: &str = "Asistencia iniciada";
pub(super) const INTACT: &str = "Carpeta original presente e íntegra";
pub(super) const ABSENT: &str = "Carpeta ausente tras la asistencia";
pub(super) const RESTORED: &str = "Carpeta restaurada y verificada";
pub(super) const UNCERTAIN: &str = "Resultado incierto o contenido modificado";
pub(super) const STATUSES: [&str; 5] = [STARTED, INTACT, ABSENT, RESTORED, UNCERTAIN];

pub(super) fn latest(db: &Connection, f: &Fixture) -> Result<Option<String>> {
    db.query_row(
        "SELECT result FROM cleanup_history
         WHERE client_id=? AND job_id=? AND result IN (?,?,?,?,?)
         ORDER BY id DESC LIMIT 1",
        params![f.client, f.job, STARTED, INTACT, ABSENT, RESTORED, UNCERTAIN],
        |r| r.get(0),
    )
    .optional()
    .map_err(err)
}

pub(super) fn can_start(status: Option<&str>) -> bool {
    matches!(status, None | Some(INTACT | RESTORED))
}

pub(super) fn start(
    f: &Fixture,
    selected: (i64, &str),
    roots: &storage_scan::SyncRoots,
    open_selection: impl FnOnce(&Path) -> Result<()>,
) -> Result<String> {
    f.with_verified_sample(Some(selected), roots, |db, row, path| {
        if !can_start(latest(db, f)?.as_deref()) {
            return Err("Comprueba el estado de la asistencia anterior.".into());
        }
        open_selection(path)?;
        let detail = format!(
            "{}. Comprueba la selección en el Explorador. Cancela si Windows propone eliminar permanentemente.",
            path.display()
        );
        f.event(db, row, STARTED, &detail).map_err(|e| {
            format!("Se abrió el Explorador, pero no se pudo registrar la asistencia. Cancela la intervención. {e}")
        })?;
        Ok(format!("{STARTED}. {detail}"))
    })
}

pub(super) fn observe(f: &Fixture) -> Result<String> {
    let db = store::connect(&f.lab.db)?;
    let (assistance, folder): (i64, i64) = db
        .query_row(
            "SELECT id,folder_id FROM cleanup_history WHERE client_id=? AND job_id=?
             AND result=? ORDER BY id DESC LIMIT 1",
            params![f.client, f.job, STARTED],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(err)?
        .ok_or("Inicia una asistencia antes de comprobar la carpeta.")?;
    let row = list(&db, f.client)?
        .into_iter()
        .find(|r| r.id == folder && r.claims.len() == 1 && r.claims[0].job == f.job)
        .ok_or("Falta el registro de la muestra asistida.")?;
    let was_absent: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM cleanup_history
             WHERE client_id=? AND job_id=? AND folder_id=? AND id>? AND result=?)",
            params![f.client, f.job, folder, assistance, ABSENT],
            |r| r.get(0),
        )
        .map_err(err)?;
    let observed = (|| -> Result<bool> {
        let parent = f
            .path
            .parent()
            .ok_or("Falta el contenedor de la muestra.")?;
        let _parents = recovery::pins(&f.lab, "Demo", f.relative_to_demo(parent)?)?;
        f.require_recovery(&db)?;
        if !f.witness_ok()? {
            return Err("El testigo cambió.".into());
        }
        if !f.source_entry_exists()? {
            return Ok(false);
        }
        if !f.source_intact()? {
            return Err("Cambió la identidad o el contenido de la muestra.".into());
        }
        Ok(true)
    })();
    let (status, detail) = match observed {
        Ok(true) => (
            if was_absent { RESTORED } else { INTACT },
            format!(
                "Identidad de carpeta y archivo, testigo y copia comprobados. SHA-256 {}.",
                diagnostic::sha(&f.payload)
            ),
        ),
        Ok(false) => (
            ABSENT,
            "La entrada original falta en su contenedor. Destino sin confirmar.".into(),
        ),
        Err(reason) => (UNCERTAIN, reason),
    };
    f.event(&db, &row, status, &detail)?;
    Ok(format!("{status}. {detail}"))
}

pub(super) fn show_in_explorer(path: &Path) -> Result<()> {
    // Zero child items selects this PIDL in its containing folder.
    with_shell_item(path, |item| unsafe {
        windows::Win32::UI::Shell::SHOpenFolderAndSelectItems(item, None, 0).map_err(err)
    })
}

fn with_shell_item(
    path: &Path,
    on_item: impl FnOnce(*const windows::Win32::UI::Shell::Common::ITEMIDLIST) -> Result<()>,
) -> Result<()> {
    use std::os::windows::ffi::OsStringExt;
    use windows::core::HSTRING;
    use windows::Win32::System::Com::{
        CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{SHGetPathFromIDListEx, SHParseDisplayName, GPFIDL_DEFAULT};

    // The caller holds the verified directory chain on the background thread.
    let name = HSTRING::from(path.as_os_str());
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED)
            .ok()
            .map_err(err)?;
        let mut item = std::ptr::null_mut();
        let result = SHParseDisplayName(&name, None, &mut item, 0, None)
            .map_err(err)
            .and_then(|()| {
                if item.is_null() {
                    return Err("El Explorador no pudo identificar la muestra.".into());
                }
                let mut resolved = vec![0; name.len().max(260) + 1];
                if !SHGetPathFromIDListEx(item, &mut resolved, GPFIDL_DEFAULT).as_bool() {
                    return Err("El Explorador no confirmó una ruta local para la muestra.".into());
                }
                let end = resolved
                    .iter()
                    .position(|&unit| unit == 0)
                    .ok_or("El Explorador devolvió una ruta incompleta.")?;
                if Path::new(&std::ffi::OsString::from_wide(&resolved[..end])) != path {
                    return Err("La ruta del Explorador difiere de la muestra comprobada.".into());
                }
                on_item(item)
            });
        CoTaskMemFree(Some(item.cast()));
        CoUninitialize();
        result
    }
}

#[cfg(test)]
#[test]
fn assisted_native_shell_resolves_only_the_generated_sample() {
    let tmp = tempfile::tempdir().unwrap();
    let f = Fixture::new(tmp.path()).unwrap();
    let similar = f.path.with_file_name(format!(
        "{} copia",
        f.path.file_name().unwrap().to_string_lossy()
    ));
    fs::create_dir(&similar).unwrap();
    let pins = recovery::pins(&f.lab, "Demo", f.relative_to_demo(&f.path).unwrap()).unwrap();
    let leaf = pins.last().unwrap();
    f.checked_volume(leaf).unwrap();
    with_shell_item(&leaf.path, |item| {
        assert!(!item.is_null());
        Ok(())
    })
    .unwrap();
    f.contents().unwrap();
    assert!(similar.is_dir());
}

#[cfg(test)]
#[path = "tests_assisted_tree.rs"]
mod tree_tests;

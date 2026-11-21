use crate::{fsops::Result, store};
use rusqlite::{Connection, OpenFlags};
use std::path::{Path, PathBuf};

/// Build and validate a separate database, then atomically expose it.
pub fn prepare(base: &Path, source: Option<&Path>) -> Result<PathBuf> {
    let dest = base.join("workspace-v3.sqlite3");
    if dest.try_exists().map_err(|e| e.to_string())? {
        store::init(&dest)?;
        return Ok(dest);
    }
    let staged = tempfile::NamedTempFile::new_in(base).map_err(|e| e.to_string())?;
    if let Some(source) = source {
        let db = Connection::open_with_flags(source, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(store::err)?;
        let version: i64 = db
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(store::err)?;
        if !(1..=3).contains(&version) {
            return Err("La copia no es una base compatible de Creative Workspace.".into());
        }
        db.execute(
            "VACUUM INTO ?",
            [staged.path().to_str().ok_or("Ruta inválida")?],
        )
        .map_err(store::err)?;
    }
    store::init(staged.path())?;
    {
        let db = store::connect(staged.path())?;
        let integrity: String = db
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(store::err)?;
        let invalid: i64 = db
            .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| {
                r.get(0)
            })
            .map_err(store::err)?;
        if integrity != "ok" || invalid != 0 {
            return Err("La copia no superó la comprobación de integridad.".into());
        }
        db.prepare("SELECT d.verified_at,c.root,j.folder,r.scope_id FROM clients c,jobs j,revisions r,verifications d,deliveries LIMIT 0").map_err(store::err)?;
    }
    staged.as_file().sync_all().map_err(|e| e.to_string())?;
    staged.persist_noclobber(&dest).map_err(|e| e.to_string())?;
    Ok(dest)
}

pub fn startup(base: &Path) -> Result<Option<PathBuf>> {
    let old = base.join("workspace.sqlite3");
    if base
        .join("workspace-v3.sqlite3")
        .try_exists()
        .map_err(|e| e.to_string())?
    {
        return prepare(base, None).map(Some);
    }
    let legacy = old.try_exists().map_err(|e| e.to_string())?;
    let description = if legacy {
        "Para continuar con tus encargos de la 0.2, pulsa Sí. Se copiará workspace.sqlite3 automáticamente. Pulsa No solo si quieres elegir otro respaldo SQLite de Creative Workspace en tu equipo."
    } else {
        "Sí: crear un espacio de datos nuevo. No: restaurar un respaldo existente. Cancelar: salir."
    };
    let source = match rfd::MessageDialog::new()
        .set_title("Preparar Creative Workspace 0.3")
        .set_description(description)
        .set_buttons(rfd::MessageButtons::YesNoCancel)
        .show()
    {
        rfd::MessageDialogResult::Yes => legacy.then_some(old),
        rfd::MessageDialogResult::No => match rfd::FileDialog::new()
            .set_title("Elegir un respaldo SQLite de Creative Workspace")
            .set_directory(base)
            .add_filter("Base de Creative Workspace", &["sqlite3", "sqlite", "db"])
            .add_filter("Todos los archivos", &["*"])
            .pick_file()
        {
            Some(p) => Some(p),
            None => return Ok(None),
        },
        _ => return Ok(None),
    };
    prepare(base, source.as_deref()).map(Some)
}

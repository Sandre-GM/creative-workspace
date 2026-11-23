use crate::{fsops::Result, store};
use rusqlite::{Connection, OpenFlags};
use std::path::{Path, PathBuf};

/// Build and validate a separate database, then atomically expose it.
pub fn prepare(base: &Path, source: Option<&Path>) -> Result<PathBuf> {
    let dest = base.join("workspace-v10.sqlite3");
    if dest.try_exists().map_err(|e| e.to_string())? {
        let db = readonly(&dest)?;
        if version(&db)? != 10 {
            return Err("La base activa tiene una versión inesperada.".into());
        }
        validate(&db)?;
        store::jobs(&db, -1)?;
        store::clients(&db)?;
        return Ok(dest);
    }
    let staged = tempfile::NamedTempFile::new_in(base).map_err(|e| e.to_string())?;
    let mut counts = Vec::new();
    if let Some(source) = source {
        let db = readonly(source)?;
        let v = version(&db)?;
        if !(1..=10).contains(&v) {
            return Err("Selecciona un respaldo de Creative Workspace compatible.".into());
        }
        let backup = tempfile::Builder::new()
            .prefix("respaldo-")
            .suffix(".sqlite3")
            .tempfile_in(base)
            .map_err(|e| e.to_string())?;
        db.execute(
            "VACUUM INTO ?",
            [backup.path().to_str().ok_or("Ruta inválida")?],
        )
        .map_err(store::err)?;
        let snapshot = readonly(backup.path())?;
        validate(&snapshot)?;
        for (table, min) in [
            ("clients", 1),
            ("jobs", 1),
            ("scopes", 2),
            ("scope_items", 2),
            ("deliveries", 3),
            ("revisions", 3),
            ("verifications", 3),
            ("scope_origins", 5),
            ("scope_additions", 5),
            ("storage_paths", 7),
            ("storage_totals", 8),
            ("cleanup_history", 8),
            ("job_relations", 10),
            ("independent_requests", 10),
        ] {
            if v >= min {
                counts.push((table, count(&snapshot, table)?));
            }
        }
        drop(snapshot);
        backup.as_file().sync_all().map_err(|e| e.to_string())?;
        let (_file, path) = backup.keep().map_err(|e| e.to_string())?;
        std::fs::copy(path, staged.path()).map_err(|e| e.to_string())?;
    }
    store::init(staged.path())?;
    {
        let db = readonly(staged.path())?;
        validate(&db)?;
        store::jobs(&db, -1)?;
        store::clients(&db)?;
        for (table, before) in counts {
            if count(&db, table)? != before {
                return Err(format!("Cambió el número de registros de {table}."));
            }
        }
    }
    staged.as_file().sync_all().map_err(|e| e.to_string())?;
    staged.persist_noclobber(&dest).map_err(|e| e.to_string())?;
    Ok(dest)
}

fn readonly(path: &Path) -> Result<Connection> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(store::err)
}
fn version(db: &Connection) -> Result<i64> {
    db.query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(store::err)
}
fn count(db: &Connection, table: &str) -> Result<i64> {
    db.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
        .map_err(store::err)
}
fn validate(db: &Connection) -> Result<()> {
    let integrity: String = db
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(store::err)?;
    if integrity != "ok" || count(db, "pragma_foreign_key_check")? != 0 {
        return Err("Falló la comprobación de integridad del respaldo.".into());
    }
    Ok(())
}
pub fn legacy(base: &Path) -> Result<Option<PathBuf>> {
    for name in [
        "workspace-v9.sqlite3",
        "workspace-v8.sqlite3",
        "workspace-v7.sqlite3",
        "workspace-v6.sqlite3",
        "workspace-v5.sqlite3",
        "workspace-v4.sqlite3",
        "workspace-v3.sqlite3",
        "workspace.sqlite3",
    ] {
        let path = base.join(name);
        if path.try_exists().map_err(|e| e.to_string())? {
            return Ok(Some(path));
        }
    }
    Ok(None)
}

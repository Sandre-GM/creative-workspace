use crate::{fsops::Result, store};
use rusqlite::{Connection, OpenFlags};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ, FILE_SHARE_WRITE,
};
pub const ACTIVE: &str = "workspace-v13.sqlite3";
pub const PREVIOUS: &str = "workspace-v12.sqlite3";

pub fn database_exists(path: &Path) -> Result<bool> {
    match std::fs::symlink_metadata(path) {
        Ok(m) if m.is_file() && m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0 => Ok(true),
        Ok(_) => Err("Se esperaba una base local ordinaria.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

fn pin_database(path: &Path, share: u32) -> Result<std::fs::File> {
    let handle = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(share)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .map_err(|e| e.to_string())?;
    let meta = handle.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err("Se esperaba una base local ordinaria.".into());
    }
    Ok(handle)
}

/// Build and validate a separate database, then atomically expose it.
#[cfg(test)]
pub fn prepare(base: &Path, source: Option<&Path>) -> Result<PathBuf> {
    prepare_workspace(base, source).map(|(path, _)| path)
}

pub fn prepare_workspace(base: &Path, source: Option<&Path>) -> Result<(PathBuf, Vec<store::Client>)> {
    let dest = base.join(ACTIVE);
    if database_exists(&dest)? {
        let _pin = pin_database(&dest, FILE_SHARE_READ | FILE_SHARE_WRITE)?;
        let db = readonly(&dest)?;
        if version(&db)? != store::SCHEMA_VERSION {
            return Err("La base activa tiene una versión inesperada.".into());
        }
        validate(&db)?;
        validate_memberships(&db)?;
        count(&db, "assistance_attempts")?;
        count(&db, "assistance_events")?;
        count(&db, "cleanup_authorizations")?;
        count(&db, "manual_cleanups")?;
        store::jobs(&db, -1)?;
        return Ok((dest, store::clients(&db)?));
    }
    let staged = tempfile::NamedTempFile::new_in(base).map_err(|e| e.to_string())?;
    let mut counts = Vec::new();
    let mut snapshot_info = None;
    // Hold the reservation through persist_noclobber, including in WAL mode.
    let _writer_guard = source.map(lock_source).transpose()?;
    if let Some(source) = source {
        let db = readonly(source)?;
        let v = version(&db)?;
        if !(1..=store::SCHEMA_VERSION).contains(&v) {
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
            ("scope_memberships", 11),
            ("scope_item_memberships", 11),
            ("scope_membership_requests", 11),
            ("assistance_attempts", 12),
            ("assistance_events", 12),
            ("cleanup_authorizations", 13),
            ("manual_cleanups", 13),
        ] {
            if v >= min {
                counts.push((table, count(&snapshot, table)?));
            }
        }
        drop(snapshot);
        backup.as_file().sync_all().map_err(|e| e.to_string())?;
        let (_file, path) = backup.keep().map_err(|e| e.to_string())?;
        std::fs::copy(&path, staged.path()).map_err(|e| e.to_string())?;
        snapshot_info = Some((path, v));
    }
    store::init(staged.path())?;
    let clients;
    {
        let db = readonly(staged.path())?;
        validate(&db)?;
        validate_memberships(&db)?;
        clients = store::clients(&db)?;
        for client in &clients {
            store::jobs(&db, client.id)?;
            crate::scopes::list(&db, client.id)?;
        }
        if let Some((path, _)) = &snapshot_info {
            db.execute(
                "ATTACH DATABASE ? AS prior",
                [path.to_str().ok_or("Ruta inválida")?],
            )
            .map_err(store::err)?;
        }
        for (table, before) in counts {
            if count(&db, table)? != before {
                return Err(format!("Cambió el número de registros de {table}."));
            }
            if snapshot_info.as_ref().is_some_and(|(_, v)| *v >= 10) {
                let sql = format!(
                    "SELECT EXISTS(SELECT * FROM prior.{table} EXCEPT SELECT * FROM main.{table})"
                );
                if db
                    .query_row(&sql, [], |r| r.get::<_, bool>(0))
                    .map_err(store::err)?
                {
                    return Err(format!("Cambió el contenido de {table}."));
                }
            }
        }
        if snapshot_info.as_ref().is_some_and(|(_, v)| *v >= 10) {
            for view in ["job_cycles", "scope_history"] {
                let sql=format!("SELECT EXISTS(SELECT * FROM prior.{view} EXCEPT SELECT * FROM main.{view})
                                 OR EXISTS(SELECT * FROM main.{view} EXCEPT SELECT * FROM prior.{view})");
                if db
                    .query_row(&sql, [], |r| r.get::<_, bool>(0))
                    .map_err(store::err)?
                {
                    return Err(format!("Cambió la proyección histórica de {view}."));
                }
            }
        }
        if snapshot_info.as_ref().is_some_and(|(_, v)| *v < 11) {
            let mismatch:bool=db.query_row("SELECT
                (SELECT count(*) FROM scope_memberships) != (SELECT count(*) FROM (SELECT DISTINCT client_id,job_id,scope_id FROM scope_items))
                OR EXISTS(SELECT client_id,job_id,scope_id FROM scope_items EXCEPT SELECT client_id,job_id,scope_id FROM scope_memberships WHERE ended_at IS NULL)",[],|r|r.get(0)).map_err(store::err)?;
            if mismatch {
                return Err("La migración cambió los vínculos iniciales.".into());
            }
        }
    }
    staged.as_file().sync_all().map_err(|e| e.to_string())?;
    staged.persist_noclobber(&dest).map_err(|e| e.to_string())?;
    Ok((dest, clients))
}

fn validate_memberships(db: &Connection) -> Result<()> {
    if count(db, "scope_items")? != count(db, "scope_item_memberships")? {
        return Err("Falta la correspondencia de un elemento de scope.".into());
    }
    count(db, "scope_membership_requests")?;
    Ok(())
}

fn lock_source(path: &Path) -> Result<SourceLock> {
    let mut parents = Vec::new();
    for ancestor in path
        .ancestors()
        .skip(1)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
    {
        // A volume root cannot be replaced by renaming a directory entry.
        if ancestor.parent().is_some() {
            use windows_sys::Win32::Storage::FileSystem::{
                FILE_FLAG_BACKUP_SEMANTICS, FILE_READ_ATTRIBUTES,
            };
            let dir = std::fs::OpenOptions::new()
                .access_mode(FILE_READ_ATTRIBUTES)
                .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
                .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
                .open(ancestor)
                .map_err(|e| {
                    format!(
                        "No se pudo proteger el directorio de origen {}: {e}",
                        ancestor.display()
                    )
                })?;
            let meta = dir.metadata().map_err(|e| e.to_string())?;
            if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                return Err("La ruta de origen contiene un punto de reanálisis.".into());
            }
            parents.push(dir);
        }
    }
    let handle = pin_database(path, FILE_SHARE_READ | FILE_SHARE_WRITE)?;
    // Read-only backups can be guarded by Windows even without SQLite write access.
    if let Ok(exclusive) = pin_database(path, FILE_SHARE_READ) {
        return Ok(SourceLock {
            _file: exclusive,
            _reservation: None,
            _parents: parents,
        });
    }
    let db = store::connect(path)?;
    db.execute_batch("BEGIN IMMEDIATE").map_err(store::err)?;
    Ok(SourceLock {
        _file: handle,
        _reservation: Some(db),
        _parents: parents,
    })
}
struct SourceLock {
    _file: std::fs::File,
    _reservation: Option<Connection>,
    _parents: Vec<std::fs::File>,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reservation_excludes_writers_in_rollback_and_wal_modes() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("muestra.sqlite3");
        store::init(&path).unwrap();
        let other = store::connect(&path).unwrap();
        other.busy_timeout(std::time::Duration::ZERO).unwrap();
        for mode in ["DELETE", "WAL"] {
            other
                .execute_batch(&format!("PRAGMA journal_mode={mode}"))
                .unwrap();
            let reservation = lock_source(&path).unwrap();
            assert!(other.execute_batch("BEGIN IMMEDIATE").is_err());
            assert_eq!(version(&readonly(&path).unwrap()).unwrap(), store::SCHEMA_VERSION);
            drop(reservation);
            other.execute_batch("BEGIN IMMEDIATE; ROLLBACK").unwrap();
        }
    }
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
        PREVIOUS,
        "workspace-v11.sqlite3",
        "workspace-v10.sqlite3",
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
        if database_exists(&path)? {
            return Ok(Some(path));
        }
    }
    Ok(None)
}

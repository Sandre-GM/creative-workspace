use crate::{
    fsops::{self, Dir, Result},
    store, Lab,
};
use rusqlite::{params, TransactionBehavior};
use std::{fs, io};

impl Lab {
    pub fn folders(&self, job: i64) -> Result<[Dir; 4]> {
        let db = store::connect(&self.db)?;
        let (root, day, folder, _) = store::location(&db, job)?;
        let folder = folder.ok_or("Este encargo no tiene carpeta vinculada.")?;
        let arena = Dir::pin(&self.arena)?;
        let client = arena.child(&root, false)?;
        let date = client.child(&day, false)?;
        let dir = date.child(&folder, false)?;
        Ok([arena, client, date, dir])
    }
    pub fn provision(&self, job: i64) -> Result<()> {
        let mut db = store::connect(&self.db)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(store::err)?;
        let (root, day, assigned, status) = store::location(&tx, job)?;
        if assigned.is_some() || status == "none" {
            return Ok(());
        }
        let (client_id, title): (i64, String) = tx
            .query_row(
                "SELECT client_id,folder_title FROM jobs WHERE id=? AND lifecycle='current'",
                [job],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(store::err)?;
        let mut q = tx
            .prepare("SELECT folder FROM jobs WHERE client_id=? AND day=? AND folder IS NOT NULL")
            .map_err(store::err)?;
        let names = q
            .query_map(params![client_id, day], |r| r.get::<_, String>(0))
            .map_err(store::err)?;
        let reserved = names
            .map(|n| n.map(|s| s.to_uppercase()))
            .collect::<rusqlite::Result<std::collections::HashSet<_>>>()
            .map_err(store::err)?;
        drop(q);
        let result = (|| -> Result<String> {
            fsops::name(&title)?;
            let arena = Dir::pin(&self.arena)?;
            let client = arena.child(&root, false)?;
            let date = client.child(&day, true)?;
            for attempt in 0..1000 {
                let candidate = match attempt {
                    0 => title.clone(),
                    1 => format!("{title} [{job}]"),
                    n => format!("{title} [{job}-{n}]"),
                };
                if reserved.contains(&candidate.to_uppercase()) {
                    continue;
                }
                let path = date.path.join(&candidate);
                match fs::create_dir(&path) {
                    Ok(()) => {
                        let _pin = Dir::pin(&path)?;
                        return Ok(candidate);
                    }
                    Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                    Err(e) => return Err(e.to_string()),
                }
            }
            Err("Demasiadas colisiones en la carpeta de fecha.".into())
        })();
        match &result {
            Ok(folder) => tx.execute(
                "UPDATE jobs SET folder=?,status='ready',detail='',availability='available',checked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?",
                params![folder, job],
            ),
            Err(error) => tx.execute(
                "UPDATE jobs SET status='error',detail=? WHERE id=?",
                params![error, job],
            ),
        }
        .map_err(store::err)?;
        tx.commit().map_err(store::err)?;
        result.map(|_| ())
    }
}

use crate::fsops::Result;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{path::Path, time::Duration};

#[derive(Serialize)]
pub struct Client {
    pub id: i64,
    pub name: String,
    pub root: String,
}
#[derive(Serialize)]
pub struct Job {
    pub id: i64,
    pub day: String,
    pub name: String,
    pub folder: Option<String>,
    pub status: String,
    pub detail: String,
}

pub fn connect(path: &Path) -> Result<Connection> {
    let db = Connection::open(path).map_err(err)?;
    db.busy_timeout(Duration::from_secs(5)).map_err(err)?;
    db.execute_batch("PRAGMA foreign_keys=ON").map_err(err)?;
    Ok(db)
}
pub fn init(path: &Path) -> Result<()> {
    let mut db = connect(path)?;
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(err)?;
    let version: i64 = tx
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(err)?;
    if version > 3 {
        return Err("Versión de base de datos más reciente.".into());
    }
    if version == 0 {
        tx.execute_batch(include_str!("../sql/schema.sql"))
            .map_err(err)?;
    }
    if version < 2 {
        tx.execute_batch(include_str!("../sql/v2.sql"))
            .map_err(err)?;
    }
    if version < 3 {
        tx.execute_batch(include_str!("../sql/v3.sql"))
            .map_err(err)?;
    }
    tx.commit().map_err(err)
}
pub fn err(e: rusqlite::Error) -> String {
    e.to_string()
}
pub fn clients(db: &Connection) -> Result<Vec<Client>> {
    let mut q = db
        .prepare("SELECT id,name,root FROM clients ORDER BY name")
        .map_err(err)?;
    let rows = q
        .query_map([], |r| {
            Ok(Client {
                id: r.get(0)?,
                name: r.get(1)?,
                root: r.get(2)?,
            })
        })
        .map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}
pub fn add_client(db: &Connection, name: &str, root: &str) -> Result<i64> {
    db.execute(
        "INSERT INTO clients(name,root) VALUES (?,?)",
        params![name, root],
    )
    .map_err(err)?;
    Ok(db.last_insert_rowid())
}
pub fn jobs(db: &Connection, client: i64) -> Result<Vec<Job>> {
    let mut q = db
        .prepare(
            "SELECT id,day,name,status,detail,folder FROM jobs WHERE client_id=? ORDER BY id DESC",
        )
        .map_err(err)?;
    let rows = q
        .query_map([client], |r| {
            Ok(Job {
                id: r.get(0)?,
                day: r.get(1)?,
                name: r.get(2)?,
                status: r.get(3)?,
                detail: r.get(4)?,
                folder: r.get(5)?,
            })
        })
        .map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}
pub fn insert_job(
    db: &Connection,
    client: i64,
    day: &str,
    title: &str,
    folder: bool,
) -> Result<i64> {
    db.execute(
        "INSERT INTO jobs(client_id,day,name,status) VALUES (?,?,?,?)",
        params![client, day, title, if folder { "pending" } else { "none" }],
    )
    .map_err(err)?;
    Ok(db.last_insert_rowid())
}
pub fn location(db: &Connection, job: i64) -> Result<(String, String, Option<String>, String)> {
    db.query_row(
        "SELECT root,day,folder,status FROM jobs j JOIN clients c ON c.id=j.client_id WHERE j.id=?",
        [job],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )
    .map_err(err)
}

use rusqlite::{params, Connection};
use serde::Serialize;
use std::{path::Path, time::Duration};
use crate::fsops::Result;

#[derive(Serialize)]
pub struct Client { pub id: i64, pub name: String, pub root: String }
#[derive(Serialize)]
pub struct Job { pub id: i64, pub day: String, pub name: String, pub status: String, pub detail: String }

pub fn connect(path: &Path) -> Result<Connection> {
    let db = Connection::open(path).map_err(err)?;
    db.busy_timeout(Duration::from_secs(5)).map_err(err)?;
    db.execute_batch("PRAGMA foreign_keys=ON").map_err(err)?;
    Ok(db)
}
pub fn init(path: &Path) -> Result<()> {
    let db = connect(path)?;
    let version: i64 = db.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(err)?;
    if version > 1 { return Err("Versión de base de datos más reciente.".into()); }
    db.execute_batch(include_str!("../sql/schema.sql")).map_err(err)
}
fn err(e: rusqlite::Error) -> String { e.to_string() }
pub fn clients(db: &Connection) -> Result<Vec<Client>> {
    let mut q = db.prepare("SELECT id,name,root FROM clients ORDER BY name").map_err(err)?;
    let rows = q.query_map([], |r| Ok(Client{id:r.get(0)?,name:r.get(1)?,root:r.get(2)?})).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}
pub fn add_client(db: &Connection, name: &str, root: &str) -> Result<i64> {
    db.execute("INSERT INTO clients(name,root) VALUES (?,?)",params![name,root]).map_err(err)?;
    Ok(db.last_insert_rowid())
}
pub fn jobs(db: &Connection, client: i64) -> Result<Vec<Job>> {
    let mut q = db.prepare("SELECT id,day,name,status,detail FROM jobs WHERE client_id=? ORDER BY id DESC").map_err(err)?;
    let rows = q.query_map([client], |r| Ok(Job{id:r.get(0)?,day:r.get(1)?,name:r.get(2)?,status:r.get(3)?,detail:r.get(4)?})).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}
pub fn register(db: &Connection, client: i64, day: &str, name: &str) -> Result<i64> {
    db.execute(include_str!("../sql/register.sql"),params![client,day,name]).map_err(err)?;
    db.query_row("SELECT id FROM jobs WHERE client_id=? AND day=? AND name=?",params![client,day,name],|r| r.get(0)).map_err(err)
}
pub fn location(db: &Connection, job: i64) -> Result<(String,String,String)> {
    db.query_row("SELECT root,day,j.name FROM jobs j JOIN clients c ON c.id=j.client_id WHERE j.id=?",[job],
        |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?))).map_err(err)
}
pub fn finish(db: &Connection, id: i64, result: &Result<()>) -> Result<()> {
    let (status, detail) = match result { Ok(()) => ("ready",""), Err(e) => ("error",e.as_str()) };
    db.execute("UPDATE jobs SET status=?, detail=? WHERE id=?",params![status,detail,id]).map_err(err)?;
    Ok(())
}

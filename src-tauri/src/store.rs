use crate::fsops::Result;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{path::Path, time::Duration};

pub const SCHEMA_VERSION: i64 = 13;
pub(crate) const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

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
    pub production: String,
    pub retention: String,
    pub availability: String,
    pub checked_at: Option<String>,
    pub delivery: String,
    pub current_revision: Option<i64>,
    pub close_rule: String,
    pub historical_delivery: Option<String>,
    pub lifecycle: String,
    pub priority: Option<i64>,
    pub admin_notes: String,
    pub scopes: String,
    pub link_id: Option<i64>,
    pub unverified: bool,
    pub source_id: Option<i64>,
    pub relation_kind: Option<String>,
}

pub fn connect(path: &Path) -> Result<Connection> {
    configure(
        Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)
            .map_err(err)?,
    )
}
fn configure(db: Connection) -> Result<Connection> {
    db.busy_timeout(BUSY_TIMEOUT).map_err(err)?;
    db.execute_batch("PRAGMA foreign_keys=ON").map_err(err)?;
    Ok(db)
}
pub fn init(path: &Path) -> Result<()> {
    let mut db = configure(Connection::open(path).map_err(err)?)?;
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(err)?;
    let version: i64 = tx
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(err)?;
    if version > SCHEMA_VERSION {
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
    if version < 4 {
        tx.execute_batch(include_str!("../sql/v4.sql"))
            .map_err(err)?;
    }
    if version < 5 {
        tx.execute_batch(include_str!("../sql/v5.sql"))
            .map_err(err)?;
    }
    if version < 6 {
        tx.execute_batch(include_str!("../sql/v6.sql"))
            .map_err(err)?;
    }
    if version < 7 {
        tx.execute_batch(include_str!("../sql/v7.sql"))
            .map_err(err)?;
    }
    if version < 8 {
        tx.execute_batch(include_str!("../sql/v8.sql"))
            .map_err(err)?;
    }
    if version < 9 {
        tx.execute_batch(include_str!("../sql/v9.sql"))
            .map_err(err)?;
    }
    if version < 10 {
        tx.execute_batch(include_str!("../sql/v10.sql"))
            .map_err(err)?;
    }
    if version < 11 {
        tx.execute_batch(include_str!("../sql/v11.sql")).map_err(err)?;
    }
    if version < 12 {
        tx.execute_batch(include_str!("../sql/v12.sql")).map_err(err)?;
    }
    if version < 13 {
        tx.execute_batch(include_str!("../sql/v13.sql")).map_err(err)?;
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
            "SELECT j.id,day,name,status,detail,folder,production,retention,
            CASE WHEN a.availability='cleaned' OR a.checked >= coalesce(j.checked_at,'') THEN a.availability ELSE j.availability END,
            nullif(max(coalesce(a.checked,''),coalesce(j.checked_at,'')),''),
            COALESCE((SELECT CASE WHEN v.delivery_id IS NULL THEN 'delivered' ELSE 'verified' END FROM deliveries d LEFT JOIN verifications v ON d.id=v.delivery_id WHERE d.client_id=j.client_id AND d.job_id=j.id AND d.revision_id IS j.current_revision ORDER BY d.delivered_on DESC,d.id DESC LIMIT 1),'none'),lifecycle,priority,admin_notes,
            COALESCE((SELECT group_concat(scope_id) FROM scope_memberships WHERE client_id=j.client_id AND job_id=j.id AND ended_at IS NULL),''),
            (SELECT id FROM deliveries WHERE client_id=j.client_id AND job_id=j.id AND url IS NOT NULL ORDER BY delivered_on DESC,id DESC LIMIT 1),
            EXISTS(SELECT 1 FROM deliveries d LEFT JOIN verifications v ON d.id=v.delivery_id WHERE d.client_id=j.client_id AND d.job_id=j.id AND d.revision_id IS j.current_revision AND v.delivery_id IS NULL),
            j.current_revision,j.close_rule,
            (SELECT CASE WHEN v.delivery_id IS NULL THEN 'delivered' ELSE 'verified' END FROM deliveries d LEFT JOIN verifications v ON v.delivery_id=d.id WHERE d.client_id=j.client_id AND d.job_id=j.id AND d.revision_id IS NOT j.current_revision ORDER BY d.delivered_on DESC,d.id DESC LIMIT 1)
            , rel.source_id, rel.kind FROM job_cycles j LEFT JOIN job_relations rel ON rel.job_id=j.id AND rel.client_id=j.client_id
            LEFT JOIN storage_availability a ON a.client_id=j.client_id AND a.relative=j.day||char(92)||j.folder COLLATE NOCASE
            WHERE j.client_id=? ORDER BY j.id DESC",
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
                production: r.get(6)?,
                retention: r.get(7)?,
                availability: r.get(8)?,
                checked_at: r.get(9)?,
                delivery: r.get(10)?,
                lifecycle: r.get(11)?,
                priority: r.get(12)?,
                admin_notes: r.get(13)?,
                scopes: r.get(14)?,
                link_id: r.get(15)?,
                unverified: r.get(16)?,
                current_revision: r.get(17)?,
                close_rule: r.get(18)?,
                historical_delivery: r.get(19)?,
                source_id: r.get(20)?,
                relation_kind: r.get(21)?,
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

pub fn update_state(
    db: &Connection,
    client: i64,
    job: i64,
    field: &str,
    value: &str,
) -> Result<()> {
    let sql = match (field, value) {
        ("production", "pending" | "active" | "review" | "waiting" | "finished") => {
            "UPDATE jobs SET production=?1,finished=(?1='finished') WHERE client_id=?2 AND id=?3"
        }
        ("close_rule", "verified" | "delivered" | "production") => {
            "UPDATE jobs SET close_rule=?1 WHERE client_id=?2 AND id=?3"
        }
        ("retention", "keep" | "protect" | "review") => {
            "UPDATE jobs SET retention=?1 WHERE client_id=?2 AND id=?3"
        }
        _ => return Err("Estado inválido".into()),
    };
    if db
        .execute(sql, rusqlite::params![value, client, job])
        .map_err(err)?
        != 1
    {
        return Err("Encargo no encontrado".into());
    }
    Ok(())
}

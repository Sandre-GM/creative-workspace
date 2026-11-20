use crate::{
    fsops::{self, Result},
    store,
};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct Draft {
    pub title: String,
    pub priority: Option<i64>,
    pub kind: String,
    pub job: Option<i64>,
    pub folder: bool,
}
#[derive(Serialize)]
pub struct Entry {
    pub title: String,
    pub priority: Option<i64>,
    pub kind: String,
    pub job: i64,
    pub job_name: String,
}
#[derive(Serialize)]
pub struct Scope {
    pub id: i64,
    pub created: String,
    pub original: String,
    pub items: Vec<Entry>,
}

pub fn list(db: &Connection, client: i64) -> Result<Vec<Scope>> {
    let mut q = db
        .prepare("SELECT id,created,original FROM scopes WHERE client_id=? ORDER BY id DESC")
        .map_err(store::err)?;
    let mut items=db.prepare("SELECT i.title,i.priority,i.kind,j.id,j.name FROM scope_items i JOIN jobs j ON j.id=i.job_id WHERE i.scope_id=? AND i.client_id=? ORDER BY position").map_err(store::err)?;
    let mut rows = q.query([client]).map_err(store::err)?;
    let mut scopes = Vec::new();
    while let Some(row) = rows.next().map_err(store::err)? {
        let id = row.get(0).map_err(store::err)?;
        let entries = items
            .query_map(params![id, client], |r| {
                Ok(Entry {
                    title: r.get(0)?,
                    priority: r.get(1)?,
                    kind: r.get(2)?,
                    job: r.get(3)?,
                    job_name: r.get(4)?,
                })
            })
            .map_err(store::err)?;
        scopes.push(Scope {
            id,
            created: row.get(1).map_err(store::err)?,
            original: row.get(2).map_err(store::err)?,
            items: entries
                .collect::<rusqlite::Result<_>>()
                .map_err(store::err)?,
        });
    }
    Ok(scopes)
}

// The transaction commits all administrative data before any filesystem I/O.
pub fn save(
    db: &mut Connection,
    client: i64,
    token: &str,
    original: &str,
    items: &[Draft],
    now: chrono::DateTime<chrono::Local>,
) -> Result<(i64, Vec<i64>)> {
    if token.len() != 36
        || !token.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
        || items.is_empty()
        || items.len() > 200
        || original.len() > 100_000
    {
        return Err("Scope inválido: admite de 1 a 200 elementos y 100 KB de texto.".into());
    }
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(store::err)?;
    if let Some((id, text)) = tx
        .query_row(
            "SELECT id,original FROM scopes WHERE client_id=? AND token=?",
            params![client, token],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()
        .map_err(store::err)?
    {
        let mut q=tx.prepare("SELECT i.title,i.priority,i.kind,i.job_id,j.status FROM scope_items i JOIN jobs j ON j.id=i.job_id WHERE i.scope_id=? ORDER BY i.position").map_err(store::err)?;
        let mut saved = q.query([id]).map_err(store::err)?;
        let mut matches = text == original;
        for item in items {
            let Some(r) = saved.next().map_err(store::err)? else {
                matches = false;
                break;
            };
            let kind: String = r.get(2).map_err(store::err)?;
            let linked: i64 = r.get(3).map_err(store::err)?;
            let status: String = r.get(4).map_err(store::err)?;
            matches &= r.get::<_, String>(0).map_err(store::err)? == item.title.trim()
                && r.get::<_, Option<i64>>(1).map_err(store::err)? == item.priority
                && kind == item.kind
                && item.job == (kind == "revision").then_some(linked)
                && item.folder == (kind == "new" && status != "none");
        }
        if !matches || saved.next().map_err(store::err)?.is_some() {
            return Err(
                "Este envío ya fue guardado con contenido diferente. Consulta el historial.".into(),
            );
        }

        return Ok((id, Vec::new()));
    }
    tx.execute(
        "INSERT INTO scopes(client_id,token,original,created) VALUES (?,?,?,?)",
        params![client, token, original, now.to_rfc3339()],
    )
    .map_err(store::err)?;
    let id = tx.last_insert_rowid();
    let day = now.format("%m-%d-%y").to_string();
    let mut prepare = Vec::new();
    for (i, item) in items.iter().enumerate() {
        let title = item.title.trim();
        if title.is_empty()
            || title.chars().count() > 240
            || title.chars().any(char::is_control)
            || item.priority.is_some_and(|p| !(1..=99).contains(&p))
        {
            return Err(format!(
                "Revisa el nombre o la prioridad del elemento {}.",
                i + 1
            ));
        }
        let job = match (item.kind.as_str(), item.job, item.folder) {
            ("new", None, folder) => {
                if folder {
                    fsops::name(title)?;
                }
                let job = store::insert_job(&tx, client, &day, title, folder)?;
                if folder {
                    prepare.push(job);
                }
                job
            }
            ("revision", Some(job), false) => job,
            _ => return Err("Elige un encargo del cliente para cada revisión.".into()),
        };
        tx.execute("INSERT INTO scope_items(client_id,scope_id,position,job_id,kind,title,priority) VALUES (?,?,?,?,?,?,?)",
            params![client,id,i as i64,job,item.kind,title,item.priority]).map_err(|e|format!("No se pudo vincular el elemento {}: {}",i+1,e))?;
    }
    tx.commit().map_err(store::err)?;
    Ok((id, prepare))
}

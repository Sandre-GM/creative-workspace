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
    pub added_at: Option<String>,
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
    let mut items=db.prepare("SELECT i.title,i.priority,i.kind,j.id,j.name,i.added_at FROM scope_history i JOIN jobs j ON j.id=i.job_id WHERE i.scope_id=? AND i.client_id=? ORDER BY position").map_err(store::err)?;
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
                    added_at: r.get(5)?,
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
        let mut q=tx.prepare("SELECT i.title,i.priority,i.kind,i.job_id,j.status FROM scope_history i JOIN jobs j ON j.id=i.job_id WHERE i.scope_id=? AND i.added_at IS NULL ORDER BY i.position").map_err(store::err)?;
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
                && item.job == (kind != "new").then_some(linked)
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
                tx.execute(
                    "UPDATE jobs SET priority=? WHERE id=?",
                    params![item.priority, job],
                )
                .map_err(store::err)?;
                if folder {
                    prepare.push(job);
                }
                job
            }
            ("revision" | "linked", Some(job), false) => {
                eligible(&tx, client, id, job)?;
                job
            }
            _ => return Err("Elige un encargo del cliente para cada revisión.".into()),
        };
        tx.execute("INSERT INTO scope_items(client_id,scope_id,position,job_id,kind,title,priority) VALUES (?,?,?,?,?,?,?)",
            params![client,id,i as i64,job,if item.kind=="linked"{"new"}else{&item.kind},title,item.priority]).map_err(|e|format!("No se pudo vincular el elemento {}: {}",i+1,e))?;
        if item.kind == "linked" {
            tx.execute(
                "INSERT INTO scope_origins VALUES(?,?,1,NULL)",
                params![id, i as i64],
            )
            .map_err(store::err)?;
        }
    }
    tx.commit().map_err(store::err)?;
    Ok((id, prepare))
}

fn eligible(db: &Connection, client: i64, scope: i64, job: i64) -> Result<()> {
    let allowed:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM jobs WHERE client_id=?1 AND id=?2 AND lifecycle='current') AND NOT EXISTS(SELECT 1 FROM scope_items WHERE client_id=?1 AND scope_id=?3 AND job_id=?2)",params![client,job,scope],|r|r.get(0)).map_err(store::err)?;
    if !allowed {
        return Err(
            "Selecciona un encargo vigente de este cliente que todavía no esté en el scope.".into(),
        );
    }
    Ok(())
}
#[derive(Deserialize)]
pub struct RevisionBrief {
    pub title: String,
    pub priority: Option<i64>,
}
pub fn append(
    db: &mut Connection,
    client: i64,
    scope: i64,
    job: i64,
    revision: bool,
    changes: Option<RevisionBrief>,
) -> Result<()> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(store::err)?;
    append_row(
        &tx,
        client,
        scope,
        job,
        if revision { "revision" } else { "linked" },
        changes.as_ref(),
    )?;
    tx.commit().map_err(store::err)
}
#[tauri::command]
pub async fn append_scope(
    lab: tauri::State<'_, crate::Lab>,
    client: i64,
    scope: i64,
    job: i64,
    revision: bool,
    changes: Option<RevisionBrief>,
) -> Result<()> {
    append(
        &mut store::connect(&lab.db)?,
        client,
        scope,
        job,
        revision,
        changes,
    )
}

fn append_row(
    tx: &Connection,
    client: i64,
    scope: i64,
    job: i64,
    kind: &str,
    brief: Option<&RevisionBrief>,
) -> Result<()> {
    eligible(tx, client, scope, job)?;
    let title = brief.map(|b| b.title.trim());
    let priority = brief.and_then(|b| b.priority);
    if title.is_some_and(|s| {
        kind != "revision"
            || s.is_empty()
            || s.chars().count() > 240
            || s.chars().any(char::is_control)
    }) || priority.is_some_and(|p| !(1..=99).contains(&p))
    {
        return Err("Revisa las instrucciones y la prioridad del ajuste.".into());
    }
    let pos: i64 = tx
        .query_row(
            "SELECT coalesce(max(position)+1,0) FROM scope_items WHERE scope_id=?",
            [scope],
            |r| r.get(0),
        )
        .map_err(store::err)?;
    let now = chrono::Local::now().to_rfc3339();
    tx.execute("INSERT INTO scope_items(client_id,scope_id,position,job_id,kind,title,priority) SELECT client_id,?1,?2,id,?3,coalesce(?6,name),coalesce(?7,priority) FROM jobs WHERE id=?4 AND client_id=?5",params![scope,pos,if kind=="revision"{"revision"}else{"new"},job,client,title,priority]).map_err(store::err)?;
    tx.execute(
        "INSERT INTO scope_origins VALUES(?,?,?,?)",
        params![scope, pos, kind == "linked", now],
    )
    .map_err(store::err)?;
    if kind == "revision" {
        tx.execute(
            "UPDATE revisions SET created=? WHERE scope_id=? AND position=?",
            params![now, scope, pos],
        )
        .map_err(store::err)?;
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct Addition {
    pub name: String,
    pub folder: bool,
    pub token: String,
}
pub fn create_in_scope(
    db: &mut Connection,
    client: i64,
    scope: i64,
    input: &Addition,
) -> Result<i64> {
    let title = input.name.trim();
    if title.is_empty()
        || title.chars().count() > 240
        || title.chars().any(char::is_control)
        || input.token.len() != 36
    {
        return Err("Revisa el nombre del encargo y vuelve a intentarlo.".into());
    }
    if input.folder {
        fsops::name(title)?;
    }
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(store::err)?;
    if let Some((job,old,folder))=tx.query_row("SELECT job_id,original_title,folder FROM scope_additions WHERE client_id=? AND scope_id=? AND token=?",params![client,scope,input.token],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?,r.get::<_,bool>(2)?))).optional().map_err(store::err)?{
        if title!=old||folder!=input.folder{return Err("El envío anterior contiene datos diferentes.".into());}
        return Ok(job);
    }
    let job = store::insert_job(
        &tx,
        client,
        &chrono::Local::now().format("%m-%d-%y").to_string(),
        title,
        input.folder,
    )?;
    append_row(&tx, client, scope, job, "new", None)?;
    tx.execute(
        "INSERT INTO scope_additions VALUES(?,?,?,?,?,?)",
        params![client, scope, input.token, job, title, input.folder],
    )
    .map_err(store::err)?;
    tx.commit().map_err(store::err)?;
    Ok(job)
}
#[tauri::command]
pub async fn new_scope_job(
    lab: tauri::State<'_, crate::Lab>,
    client: i64,
    scope: i64,
    input: Addition,
) -> Result<crate::Saved> {
    let id = create_in_scope(&mut store::connect(&lab.db)?, client, scope, &input)?;
    let warnings = if input.folder {
        lab.provision(id).err().into_iter().collect()
    } else {
        Vec::new()
    };
    Ok(crate::Saved { id, warnings })
}

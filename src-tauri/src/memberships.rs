use crate::{delivery::require_job, fsops::Result, store, Lab};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};

#[derive(Serialize)]
pub struct Membership {
    id: i64,
    job: i64,
    scope: i64,
    started_at: String,
    pub ended_at: Option<String>,
    provenance: String,
    inferred: bool,
}

#[tauri::command]
pub async fn list_scope_memberships(
    lab: tauri::State<'_, Lab>,
    client: i64,
    job: Option<i64>,
) -> Result<Vec<Membership>> {
    list(&store::connect(&lab.db)?, client, job)
}

pub fn list(db: &Connection, client: i64, job: Option<i64>) -> Result<Vec<Membership>> {
    if let Some(job) = job {
        require_job(db, client, job)?;
    }
    let mut query = db
        .prepare(
            "SELECT id,job_id,scope_id,started_at,ended_at,provenance,inferred
        FROM scope_memberships WHERE client_id=?1 AND (?2 IS NULL OR job_id=?2) ORDER BY id",
        )
        .map_err(store::err)?;
    let rows = query
        .query_map(params![client, job], |r| {
            Ok(Membership {
                id: r.get(0)?,
                job: r.get(1)?,
                scope: r.get(2)?,
                started_at: r.get(3)?,
                ended_at: r.get(4)?,
                provenance: r.get(5)?,
                inferred: r.get(6)?,
            })
        })
        .map_err(store::err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(store::err)
}

#[derive(Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum Edit {
    Associate { destination: i64 },
    Unlink { expected: i64 },
    Change { expected: i64, destination: i64 },
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Receipt {
    pub closed: Option<i64>,
    pub opened: Option<i64>,
}

pub fn apply(
    db: &mut Connection,
    client: i64,
    job: i64,
    token: &str,
    edit: Edit,
) -> Result<Receipt> {
    if token.len() != 36
        || !token.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        return Err("Token de solicitud inválido.".into());
    }
    let (operation, expected, destination) = match edit {
        Edit::Associate { destination } => ("associate", None, Some(destination)),
        Edit::Unlink { expected } => ("unlink", Some(expected), None),
        Edit::Change {
            expected,
            destination,
        } => ("change", Some(expected), Some(destination)),
    };
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(store::err)?;
    let prior = tx
        .query_row(
            "SELECT job_id,operation,expected,destination,opened
         FROM scope_membership_requests WHERE client_id=? AND token=?",
            params![client, token],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<i64>>(2)?,
                    r.get::<_, Option<i64>>(3)?,
                    r.get::<_, Option<i64>>(4)?,
                ))
            },
        )
        .optional()
        .map_err(store::err)?;
    if let Some((saved_job, kind, closed, scope, opened)) = prior {
        if saved_job != job || kind != operation || expected != closed || destination != scope {
            return Err("El token ya identifica otra solicitud.".into());
        }
        return Ok(Receipt { closed, opened });
    }
    let lifecycle = tx
        .query_row(
            "SELECT lifecycle FROM jobs WHERE client_id=? AND id=?",
            params![client, job],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(store::err)?;
    match lifecycle.as_deref() {
        Some("current") => (),
        None => return Err("Encargo no disponible en este cliente.".into()),
        _ => return Err("Restaura el encargo antes de modificar sus scopes.".into()),
    }
    if let Some(scope) = destination {
        let available: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM scopes WHERE client_id=?1 AND id=?2)
             AND NOT EXISTS(SELECT 1 FROM scope_memberships WHERE client_id=?1
                            AND scope_id=?2 AND job_id=?3 AND ended_at IS NULL)",
                params![client, scope, job],
                |r| r.get(0),
            )
            .map_err(store::err)?;
        if !available {
            return Err(
                "El scope de destino no está disponible o ya tiene una asociación vigente.".into(),
            );
        }
    }
    let now = chrono::Utc::now().to_rfc3339();
    if let Some(id) = expected {
        let changed=tx.execute("UPDATE scope_memberships SET ended_at=? WHERE client_id=? AND job_id=? AND id=? AND ended_at IS NULL",params![now,client,job,id]).map_err(store::err)?;
        if changed != 1 {
            return Err(
                "El periodo solicitado ya no está vigente o no pertenece al encargo.".into(),
            );
        }
    }
    let opened = if let Some(scope) = destination {
        tx.execute("INSERT INTO scope_memberships(client_id,job_id,scope_id,started_at,provenance,inferred) VALUES(?,?,?,?,'administrative',0)",params![client,job,scope,now]).map_err(store::err)?;
        Some(tx.last_insert_rowid())
    } else {
        None
    };
    tx.execute("INSERT INTO scope_membership_requests(client_id,job_id,token,operation,expected,destination,opened) VALUES(?,?,?,?,?,?,?)",params![client,job,token,operation,expected,destination,opened]).map_err(store::err)?;
    tx.commit().map_err(store::err)?;
    Ok(Receipt {
        closed: expected,
        opened,
    })
}

#[tauri::command]
pub async fn edit_scope_membership(
    _work: crate::update_guard::Work,
    lab: tauri::State<'_, Lab>,
    client: i64,
    job: i64,
    token: String,
    edit: Edit,
) -> Result<Receipt> {
    apply(&mut store::connect(&lab.db)?, client, job, &token, edit)
}

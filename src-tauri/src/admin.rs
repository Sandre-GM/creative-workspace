use crate::{fsops::Result, store, Lab};
use rusqlite::{params, Connection, TransactionBehavior};
use tauri::State;
pub fn edit(
    db: &Connection,
    client: i64,
    job: i64,
    name: &str,
    priority: Option<i64>,
    notes: &str,
) -> Result<()> {
    let name = name.trim();
    if name.is_empty()
        || name.chars().count() > 240
        || name.chars().any(char::is_control)
        || notes.chars().count() > 4000
        || priority.is_some_and(|x| !(1..=99).contains(&x))
    {
        return Err("Escribe un nombre de 1 a 240 caracteres, prioridad de 1 a 99 y hasta 4000 caracteres de notas.".into());
    }
    let changed=db.execute("UPDATE jobs SET name=?,priority=?,admin_notes=? WHERE client_id=? AND id=? AND lifecycle='current'",params![name,priority,notes,client,job]).map_err(store::err)?;
    if changed != 1 {
        return Err("Restaura el registro antes de editarlo.".into());
    }
    Ok(())
}
pub fn change(db: &mut Connection, client: i64, job: i64, target: &str) -> Result<()> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(store::err)?;
    let current: String = tx
        .query_row(
            "SELECT lifecycle FROM jobs WHERE client_id=? AND id=?",
            params![client, job],
            |r| r.get(0),
        )
        .map_err(store::err)?;
    if !matches!(
        (current.as_str(), target),
        ("current", "archived" | "removed") | ("archived" | "removed", "current")
    ) {
        return Err("Transición de registro inválida. Actualiza la ficha.".into());
    }
    tx.execute(
        "UPDATE jobs SET lifecycle=? WHERE client_id=? AND id=?",
        params![target, client, job],
    )
    .map_err(store::err)?;
    tx.commit().map_err(store::err)
}
#[tauri::command]
pub async fn edit_job(
    _work: crate::update_guard::Work,
    lab: State<'_, Lab>,
    client: i64,
    job: i64,
    name: String,
    priority: Option<i64>,
    notes: String,
) -> Result<()> {
    edit(
        &store::connect(&lab.db)?,
        client,
        job,
        &name,
        priority,
        &notes,
    )
}
#[tauri::command]
pub async fn retire_job(_work: crate::update_guard::Work, lab: State<'_, Lab>, client: i64, job: i64, target: String) -> Result<()> {
    let _lease = lab.scan.write(client)?;
    change(&mut store::connect(&lab.db)?, client, job, &target)
}

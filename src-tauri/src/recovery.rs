use crate::{
    delivery::require_job,
    fsops::{Dir, Result},
    store::{connect, err},
    Lab,
};
use rusqlite::{params, Connection};
use std::{
    path::{Component, Path, PathBuf},
    process::Command,
};
use tauri::{Manager, State};

fn root(db: &Connection, client: i64, job: i64) -> Result<String> {
    require_job(db, client, job)?;
    db.query_row("SELECT root FROM clients WHERE id=?", [client], |r| {
        r.get(0)
    })
    .map_err(err)
}
/// Hold every ancestor until the operation has finished; never create a missing directory.
pub(super) fn pins(lab: &Lab, client_root: &str, relative: &Path) -> Result<Vec<Dir>> {
    let mut held = lab.client_pins(client_root)?;
    let root_depth = held.len();
    for part in relative.components() {
        let Component::Normal(part) = part else {
            return Err("Carpeta fuera de la raíz del cliente.".into());
        };
        let next = held
            .last()
            .unwrap()
            .child(part.to_str().ok_or("Ruta inválida")?, false)?;
        held.push(next);
    }
    if held.len() == root_depth {
        return Err("Selecciona una subcarpeta de trabajo del cliente.".into());
    }
    Ok(held)
}
pub fn add(lab: &Lab, client: i64, job: i64, title: &str, picked: Option<&Path>) -> Result<i64> {
    let db = connect(&lab.db)?;
    let client_root = root(&db, client, job)?;
    let title = title.trim();
    if title.is_empty() || title.chars().count() > 240 || title.chars().any(char::is_control) {
        return Err("Escribe un título de revisión de 1 a 240 caracteres.".into());
    }
    let parent = lab.client_path(&client_root)?;
    let relative = picked
        .map(|p| {
            p.strip_prefix(&parent)
                .map_err(|_| "Elige una carpeta dentro de la raíz de este cliente.")
        })
        .transpose()?;
    let _held = relative.map(|p| pins(lab, &client_root, p)).transpose()?;
    let folder = relative
        .map(|p| p.to_str().ok_or("Ruta inválida"))
        .transpose()?;
    db.execute(
        "INSERT INTO revisions(client_id,job_id,title,created,relative_folder) VALUES (?,?,?,?,?)",
        params![
            client,
            job,
            title,
            chrono::Local::now().to_rfc3339(),
            folder
        ],
    )
    .map_err(err)?;
    Ok(db.last_insert_rowid())
}
#[tauri::command]
pub async fn add_revision(
    _work: crate::update_guard::Work,
    app: tauri::AppHandle,
    client: i64,
    job: i64,
    title: String,
    choose: bool,
) -> Result<Option<i64>> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app.state::<Lab>();
        let base = lab.client_path(&root(&connect(&lab.db)?, client, job)?)?;
        let picked = if choose {
            match rfd::FileDialog::new()
                .set_directory(base)
                .set_title("Carpeta de trabajo existente del cliente")
                .pick_folder()
            {
                Some(path) => Some(path),
                None => return Ok(None),
            }
        } else {
            None
        };
        let _lease = lab.scan.write(client)?;
        add(&lab, client, job, &title, picked.as_deref()).map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}
pub(super) fn revision_folder_pins(lab: &Lab, client: i64, job: i64, id: i64) -> Result<Vec<Dir>> {
    let db = connect(&lab.db)?;
    let client_root = root(&db, client, job)?;
    let folder: Option<String> = db
        .query_row(
            "SELECT relative_folder FROM revisions WHERE id=? AND client_id=? AND job_id=?",
            params![id, client, job],
            |r| r.get(0),
        )
        .map_err(err)?;
    match folder {
        Some(f) => pins(lab, &client_root, Path::new(&f)),
        None => lab.folders(job),
    }
}

#[tauri::command]
pub async fn open_revision(lab: State<'_, Lab>, client: i64, job: i64, id: i64) -> Result<()> {
    let held = revision_folder_pins(&lab, client, job, id)?;
    let explorer = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Falta SystemRoot")?)
        .join("explorer.exe");
    Command::new(explorer)
        .arg(&held.last().unwrap().path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn link_revision_folder(
    _work: crate::update_guard::Work,
    app: tauri::AppHandle,
    client: i64,
    job: i64,
    id: i64,
) -> Result<bool> {
    tauri::async_runtime::spawn_blocking(move||{
 let lab=app.state::<Lab>();let db=connect(&lab.db)?;let client_root=root(&db,client,job)?;
 let parent=lab.client_path(&client_root)?;
 let Some(picked)=rfd::FileDialog::new().set_title("Vincular carpeta existente a esta revisión").set_directory(&parent).pick_folder() else{return Ok(false)};
 let _lease=lab.scan.write(client)?;
 let relative=picked.strip_prefix(&parent).map_err(|_|"Selecciona una carpeta de este cliente.")?;
 let _held=pins(&lab,&client_root,relative)?;
 let updated=db.execute("UPDATE revisions SET relative_folder=? WHERE id=? AND client_id=? AND job_id=? AND relative_folder IS NULL",params![relative.to_str().ok_or("Ruta inválida")?,id,client,job]).map_err(err)?;
 if updated!=1{return Err("La revisión ya tiene una ruta registrada o no está disponible.".into());}Ok(true)
 }).await.map_err(|e|e.to_string())?
}

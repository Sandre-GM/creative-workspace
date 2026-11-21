#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod delivery;
mod fsops;
mod provision;
mod recovery;
mod scopes;
mod store;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_delivery;
#[cfg(test)]
mod tests_scopes;
mod upgrade;

use fsops::{Dir, Result, Size};
use std::{fs, path::PathBuf, process::Command, sync::Mutex};
use tauri::{Manager, State};

struct Lab {
    arena: PathBuf,
    db: PathBuf,
    scan: Mutex<()>,
}
#[tauri::command]
async fn list_scopes(lab: State<'_, Lab>, client: i64) -> Result<Vec<scopes::Scope>> {
    scopes::list(&store::connect(&lab.db)?, client)
}
#[derive(serde::Serialize)]
struct Saved {
    id: i64,
    warnings: Vec<String>,
}
#[tauri::command]
async fn save_scope(
    app: tauri::AppHandle,
    client: i64,
    token: String,
    original: String,
    items: Vec<scopes::Draft>,
) -> Result<Saved> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app.state::<Lab>();
        apply_scope(&lab, client, &token, &original, &items)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn apply_scope(
    lab: &Lab,
    client: i64,
    token: &str,
    original: &str,
    items: &[scopes::Draft],
) -> Result<Saved> {
    let (id, create) = scopes::save(
        &mut store::connect(&lab.db)?,
        client,
        token,
        original,
        items,
        chrono::Local::now(),
    )?;
    let mut warnings = Vec::new();
    for job in create {
        if let Err(e) = lab.provision(job) {
            warnings.push(format!("Encargo #{job}: {e}"));
        }
    }
    for item in items.iter().filter(|i| i.kind == "revision") {
        if let Some(job) = item.job {
            if let Err(e) = lab.folders(job) {
                warnings.push(format!("Revisión de {}: {e}", item.title));
            }
        }
    }
    Ok(Saved { id, warnings })
}
#[tauri::command]
async fn clients(lab: State<'_, Lab>) -> Result<Vec<store::Client>> {
    store::clients(&store::connect(&lab.db)?)
}
#[tauri::command]
async fn jobs(lab: State<'_, Lab>, client: i64) -> Result<Vec<store::Job>> {
    store::jobs(&store::connect(&lab.db)?, client)
}
#[tauri::command]
async fn pick_root(lab: State<'_, Lab>) -> Result<Option<String>> {
    let arena = lab.arena.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = Dir::pin(&arena)?;
        let picked = rfd::FileDialog::new()
            .set_directory(&arena)
            .set_title("Crea o selecciona una carpeta vacía en Laboratorio")
            .pick_folder();
        picked.map(|p| fsops::selected(&arena, &p)).transpose()
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn create_client(lab: State<'_, Lab>, name: String, root: String) -> Result<i64> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 90 || name.chars().any(char::is_control) {
        return Err("Escribe un nombre de cliente de 1 a 90 caracteres.".into());
    }
    let arena = Dir::pin(&lab.arena)?;
    let folder = arena.child(fsops::root_name(&root)?, false)?;
    if fs::read_dir(&folder.path)
        .map_err(|e| e.to_string())?
        .next()
        .is_some()
    {
        return Err("Selecciona una raíz ficticia vacía.".into());
    }
    store::add_client(&store::connect(&lab.db)?, name, &root)
}
#[tauri::command]
async fn register_job(lab: State<'_, Lab>, client: i64, name: String) -> Result<i64> {
    let day = chrono::Local::now().format("%m-%d-%y").to_string();
    let id = store::insert_job(
        &store::connect(&lab.db)?,
        client,
        &day,
        fsops::name(&name)?,
        true,
    )?;
    lab.provision(id)?;
    Ok(id)
}
#[tauri::command]
async fn retry_job(lab: State<'_, Lab>, client: i64, job: i64) -> Result<()> {
    delivery::require_job(&store::connect(&lab.db)?, client, job)?;
    lab.provision(job)
}

#[tauri::command]
async fn scan_job(app: tauri::AppHandle, client: i64, job: i64) -> Result<Size> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app.state::<Lab>();
        delivery::require_job(&store::connect(&lab.db)?, client, job)?;
        let _scan = lab
            .scan
            .try_lock()
            .map_err(|_| "Hay un escaneo en curso.")?;
        let paths = lab.folders(job)?;
        fsops::measure(&paths[3])
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn open_job(lab: State<'_, Lab>, client: i64, job: i64) -> Result<()> {
    delivery::require_job(&store::connect(&lab.db)?, client, job)?;
    let paths = lab.folders(job)?;
    let windows = std::env::var_os("SystemRoot").ok_or("Falta SystemRoot")?;
    Command::new(PathBuf::from(windows).join("explorer.exe"))
        .arg(&paths[3].path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let base = app.path().app_local_data_dir()?;
            fs::create_dir_all(&base)?;
            let base_guard = Dir::pin_app_data(&base).map_err(std::io::Error::other)?;
            let arena = base_guard
                .child("Laboratorio", true)
                .map_err(std::io::Error::other)?;
            // One empty option for the first workspace. Other roots are created in the picker.
            let fresh = !base.join("workspace-v3.sqlite3").try_exists()?;
            let selected = match upgrade::startup(&base) {
                Ok(selected) => selected,
                Err(message) => {
                    rfd::MessageDialog::new()
                        .set_title("No se pudo preparar la base")
                        .set_description(message)
                        .set_level(rfd::MessageLevel::Error)
                        .show();
                    None
                }
            };
            let Some(db) = selected else {
                app.handle().exit(0);
                return Ok(());
            };
            if fresh
                && store::clients(&store::connect(&db).map_err(std::io::Error::other)?)
                    .map_err(std::io::Error::other)?
                    .is_empty()
            {
                arena
                    .child("Estudio Demo", true)
                    .map_err(std::io::Error::other)?;
            }
            app.manage(base_guard);
            app.manage(Lab {
                arena: arena.path,
                db,
                scan: Mutex::new(()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            delivery::job_detail,
            delivery::record_delivery,
            delivery::verify_delivery,
            delivery::set_policy,
            delivery::open_delivery,
            recovery::add_revision,
            recovery::open_revision,
            list_scopes,
            save_scope,
            clients,
            jobs,
            pick_root,
            create_client,
            register_job,
            retry_job,
            scan_job,
            open_job
        ])
        .run(tauri::generate_context!())
        .expect("Error al iniciar Creative Workspace");
}

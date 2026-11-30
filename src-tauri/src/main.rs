#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod admin;
mod delivery;
mod fsops;
mod inventory;
mod memberships;
mod provision;
mod recovery;
mod scopes;
mod storage_scan;
mod storage_validation;
mod store;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_delivery;
#[cfg(test)]
mod tests_memberships;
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
        fsops::input_name(&name)?,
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

#[tauri::command]
async fn initialize(app: tauri::AppHandle, action: String) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let lock = app.state::<Mutex<()>>();
        let _guard = lock.lock().map_err(|e| e.to_string())?;
        if app.try_state::<Lab>().is_some() {
            return Ok("ready".into());
        }
        let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        fs::create_dir_all(&base).map_err(|e| e.to_string())?;
        let guard = Dir::pin_app_data(&base)?;
        let existing = upgrade::database_exists(&base.join(upgrade::ACTIVE))?;
        let mut source = None;
        if !existing {
            source = upgrade::legacy(&base)?;
            let choice = if source.is_some() { "legacy" } else { "new" };
            match action.as_str() {
                "probe" => return Ok(choice.into()),
                "restore" => {
                    source = rfd::FileDialog::new()
                        .set_title("Elegir respaldo de Creative Workspace")
                        .set_directory(&base)
                        .add_filter("Respaldo", &["sqlite3", "sqlite", "db"])
                        .pick_file();
                    if source.is_none() {
                        return Ok(choice.into());
                    }
                }
                "continue" => (),
                _ => return Err("Acción inválida".into()),
            }
        }
        let db = upgrade::prepare(&base, source.as_deref())?;
        let arena = guard.child("Laboratorio", true)?;
        if store::clients(&store::connect(&db)?)?.is_empty() {
            arena.child("Estudio Demo", true)?;
        }
        app.manage(guard);
        app.manage(Lab {
            arena: arena.path,
            db,
            scan: Mutex::new(()),
        });
        Ok("ready".into())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn update_state(
    lab: State<'_, Lab>,
    client: i64,
    job: i64,
    field: String,
    value: String,
) -> Result<()> {
    let db = store::connect(&lab.db)?;
    store::update_state(&db, client, job, &field, &value)
}
#[tauri::command]
async fn check_folder(lab: State<'_, Lab>, client: i64, job: i64) -> Result<()> {
    inspect_folder(&lab, client, job)
}
fn inspect_folder(lab: &Lab, client: i64, job: i64) -> Result<()> {
    let db = store::connect(&lab.db)?;
    delivery::require_job(&db, client, job)?;
    let (root, day, folder, _) = store::location(&db, job)?;
    let state = folder
        .as_ref()
        .map(|f| fsops::availability(&lab.arena, &[&root, &day, f]))
        .unwrap_or("unlinked");
    db.execute(
        "UPDATE jobs SET availability=?,checked_at=? WHERE client_id=? AND id=?",
        rusqlite::params![state, chrono::Utc::now().to_rfc3339(), client, job],
    )
    .map_err(store::err)?;
    Ok(())
}

fn main() {
    if std::env::args_os()
        .skip(1)
        .eq([std::ffi::OsString::from("--laboratorio-supervisado")])
    {
        let mut context = tauri::generate_context!();
        context.config_mut().app.windows[0].label = "laboratorio".into();
        context.config_mut().app.windows[0].title =
            "Creative Workspace · Laboratorio ficticio".into();
        tauri::Builder::default()
            .manage(inventory::recycle_lab::supervised::Session::default())
            .invoke_handler(tauri::generate_handler![
                inventory::recycle_lab::supervised::supervised_lab,
                inventory::recycle_lab::supervised::previous_attempts,
                inventory::cleanup::open_recycle_bin
            ])
            .run(context)
            .expect("Error al abrir el laboratorio");
        return;
    }
    if std::env::args_os()
        .skip(1)
        .eq([std::ffi::OsString::from("--validar-seguridad")])
    {
        let message = match storage_validation::report() {
            Ok((path, body)) => format!("{body}\n\nInforme: {}", path.display()),
            Err(reason) => format!("Validación incompleta. {reason}"),
        };
        rfd::MessageDialog::new()
            .set_title("Seguridad del almacenamiento")
            .set_description(message)
            .show();
        return;
    }
    if std::env::args_os()
        .skip(1)
        .eq([std::ffi::OsString::from("--validar-papelera")])
    {
        inventory::recycle_lab::interactive();
        return;
    }
    tauri::Builder::default()
        .manage(Mutex::new(()))
        .manage(inventory::Scans::default())
        .manage(inventory::recycle_lab::supervised::Session::default())
        .invoke_handler(tauri::generate_handler![
            delivery::job_detail,
            delivery::record_delivery,
            delivery::verify_delivery,
            admin::edit_job,
            admin::retire_job,
            scopes::append_scope,
            memberships::list_scope_memberships,
            memberships::edit_scope_membership,
            scopes::new_scope_job,
            inventory::cleanup::storage_summary,
            inventory::cleanup::cleanup_review,
            inventory::cleanup::cleanup_local_folder,
            inventory::cleanup::open_recycle_bin,
            inventory::recycle_lab::launch_lab,
            inventory::recycle_lab::supervised::supervised_lab,
            inventory::recycle_lab::supervised::previous_attempts,
            inventory::storage_children,
            inventory::storage_assessment,
            inventory::storage_list,
            inventory::storage_scan,
            inventory::storage_cancel,
            inventory::storage_protect,
            inventory::storage_open,
            initialize,
            update_state,
            check_folder,
            delivery::open_delivery,
            recovery::add_revision,
            recovery::open_revision,
            recovery::link_revision_folder,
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

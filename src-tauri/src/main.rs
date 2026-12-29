#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod admin;
mod delivery;
mod fsops;
mod inventory;
mod memberships;
mod provision;
mod recovery;
mod scan_access;
mod scopes;
mod storage_scan;
#[cfg(any(test, feature = "laboratory"))]
mod storage_validation;
mod store;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_delivery;
#[cfg(all(test, not(feature = "updater-core")))]
mod tests_distribution;
#[cfg(test)]
mod tests_memberships;
#[cfg(test)]
mod tests_scopes;
mod upgrade;
mod update_guard;
#[cfg(feature = "updater-core")]
mod updates;
mod workspace_roots;

use fsops::{Dir, Result, Size};
use std::{fs, path::PathBuf, process::Command, sync::Mutex};
use tauri::{Manager, State};
use workspace_roots::{Environment, PendingRoot, SelectedRoot};

struct Lab {
    environment: Environment,
    arena: PathBuf,
    db: PathBuf,
    scan: scan_access::ScanAccess,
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
    _work: crate::update_guard::Work,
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
    let _lease = items.iter().any(|item| item.kind != "linked")
        .then(|| lab.scan.write(client)).transpose()?;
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

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingsInfo {
    version: String,
    schema_version: i64,
    data_directory: PathBuf,
    environment: &'static str,
    updates_enabled: bool,
    update_completed: Option<String>,
}

#[tauri::command]
fn settings_info(app: tauri::AppHandle, lab: State<'_, Lab>) -> Result<SettingsInfo> {
    let environment = if cfg!(feature = "update-acceptance") {
        "update-acceptance"
    } else if cfg!(feature = "laboratory") {
        "laboratory"
    } else if cfg!(feature = "distribution") {
        "operational"
    } else {
        "development"
    };
    Ok(SettingsInfo {
        version: app.package_info().version.to_string(),
        schema_version: store::SCHEMA_VERSION,
        data_directory: lab.db.parent().ok_or("Directorio administrativo no disponible")?.into(),
        environment,
        #[cfg(feature = "updater-core")]
        updates_enabled: updates::enabled(&app),
        #[cfg(not(feature = "updater-core"))]
        updates_enabled: false,
        #[cfg(feature = "updater-core")]
        update_completed: app.try_state::<updates::Profile>().and_then(|p| p.completed.clone()),
        #[cfg(not(feature = "updater-core"))]
        update_completed: None,
    })
}

#[tauri::command]
async fn jobs(lab: State<'_, Lab>, client: i64) -> Result<Vec<store::Job>> {
    store::jobs(&store::connect(&lab.db)?, client)
}
#[tauri::command]
async fn pick_root(_work: crate::update_guard::Work, app: tauri::AppHandle) -> Result<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app
            .try_state::<Lab>()
            .ok_or("Prepara tus espacios antes de seleccionar una carpeta.")?;
        if lab.environment == Environment::Laboratory {
            let _guard = Dir::pin(&lab.arena)?;
            return rfd::FileDialog::new()
                .set_directory(&lab.arena)
                .set_title("Crea o selecciona una carpeta vacía en Laboratorio")
                .pick_folder()
                .map(|p| fsops::selected(&lab.arena, &p)).transpose();
        }
        let pending = app.state::<PendingRoot>();
        let mut selected = pending.try_lock().map_err(|_| "Ya hay una selección de carpeta en curso.")?;
        *selected = None;
        let Some(path) = rfd::FileDialog::new().set_title("Selecciona una carpeta vacía para este espacio").pick_folder()
        else { return Ok(None); };
        let approved = SelectedRoot::from_picker(&lab, &path)?;
        let value = approved.path().to_owned();
        *selected = Some(approved);
        Ok(Some(value))
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn create_client(_work: crate::update_guard::Work, lab: State<'_, Lab>, pending: State<'_, PendingRoot>, name: String, root: String) -> Result<i64> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 90 || name.chars().any(char::is_control) {
        return Err("Escribe un nombre de cliente de 1 a 90 caracteres.".into());
    }
    if lab.environment == Environment::Operational {
        let mut selected = pending.try_lock().map_err(|_| "Ya hay una selección de carpeta en curso.")?;
        let approval = selected.as_ref().ok_or("Selecciona primero una carpeta con el diálogo de Windows.")?;
        let id = approval.register(&lab, name, &root)?;
        *selected = None;
        return Ok(id);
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
async fn register_job(_work: crate::update_guard::Work, lab: State<'_, Lab>, client: i64, name: String) -> Result<i64> {
    let _lease = lab.scan.write(client)?;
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
async fn retry_job(_work: crate::update_guard::Work, lab: State<'_, Lab>, client: i64, job: i64) -> Result<()> {
    let _lease = lab.scan.write(client)?;
    delivery::require_job(&store::connect(&lab.db)?, client, job)?;
    lab.provision(job)
}

#[tauri::command]
async fn scan_job(_work: crate::update_guard::Work, app: tauri::AppHandle, client: i64, job: i64) -> Result<Size> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app.state::<Lab>();
        delivery::require_job(&store::connect(&lab.db)?, client, job)?;
        let _scan = lab.scan.storage(client)?;
        let paths = lab.folders(job)?;
        fsops::measure(paths.last().ok_or("Falta la carpeta vinculada.")?)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn job_folder_pins(lab: &Lab, client: i64, job: i64) -> Result<Vec<Dir>> {
    delivery::require_job(&store::connect(&lab.db)?, client, job)?;
    lab.folders(job).map_err(|e| format!("Comprueba la disponibilidad de la carpeta registrada. {e}"))
}

#[tauri::command]
async fn open_job(lab: State<'_, Lab>, client: i64, job: i64) -> Result<()> {
    let paths = job_folder_pins(&lab, client, job)?;
    let windows = std::env::var_os("SystemRoot").ok_or("Falta SystemRoot")?;
    Command::new(PathBuf::from(windows).join("explorer.exe"))
        .arg(&paths.last().ok_or("Falta la carpeta vinculada.")?.path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum FolderTarget {
    Job { job: i64 },
    Revision { job: i64, id: i64 },
    Inventory { id: i64 },
}

fn validated_folder_path(lab: &Lab, client: i64, target: FolderTarget) -> Result<String> {
    let pins = match target {
        FolderTarget::Job { job } => job_folder_pins(lab, client, job),
        FolderTarget::Revision { job, id } => recovery::revision_folder_pins(lab, client, job, id),
        FolderTarget::Inventory { id } => inventory::storage_folder_pins(lab, client, id),
    }?;
    let folder = pins.last().ok_or("Falta la carpeta vinculada.")?;
    if !folder.path.is_absolute() {
        return Err("Se esperaba una ruta absoluta de la carpeta.".into());
    }
    storage_scan::confirm_location(folder.handle(), &folder.path)?;
    folder.path.to_str().map(str::to_owned).ok_or_else(|| "La ruta no se puede representar como texto.".into())
}

#[tauri::command]
async fn folder_path(app: tauri::AppHandle, client: i64, target: FolderTarget) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || validated_folder_path(&app.state::<Lab>(), client, target))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn initialize(_work: crate::update_guard::Work, app: tauri::AppHandle, action: String) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let lock = app.state::<Mutex<()>>();
        let _guard = lock.lock().map_err(|e| e.to_string())?;
        let environment = if cfg!(any(feature = "laboratory", feature = "update-acceptance")) { Environment::Laboratory } else { Environment::Operational };
        if (environment == Environment::Operational || cfg!(feature = "update-acceptance")) && !matches!(action.as_str(), "probe" | "continue") {
            return Err("La importación de respaldos queda pendiente para el entorno operativo.".into());
        }
        if app.try_state::<Lab>().is_some() {
            return Ok("ready".into());
        }
        let app_data = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        fs::create_dir_all(&app_data).map_err(|e| e.to_string())?;
        let data_guard = Dir::pin_app_data(&app_data)?;
        let base = if environment == Environment::Laboratory { app_data.clone() } else { app_data.join("Operativo") };
        if environment == Environment::Operational {
            match fs::create_dir(&base) {
                Ok(()) => (),
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => (),
                Err(error) => return Err(error.to_string()),
            }
        }
        let guard = Dir::pin_app_data(&base)?;
        #[cfg(feature = "updater-core")]
        if app.try_state::<updates::Profile>().is_none() {
            app.manage(updates::Profile::open(&guard, &app.package_info().version)?);
        }
        let existing = upgrade::database_exists(&base.join(upgrade::ACTIVE))?;
        let previous = base.join(upgrade::PREVIOUS);
        let migrate_previous = !cfg!(feature = "update-acceptance") && !existing && upgrade::database_exists(&previous)?;
        let mut source = if cfg!(feature = "update-acceptance") {
            None
        } else if migrate_previous {
            Some(previous)
        } else if !existing && environment == Environment::Laboratory {
            upgrade::legacy(&base)?
        } else {
            None
        };
        if !existing && !migrate_previous {
            let choice = if source.is_some() { "legacy" } else { "new" };
            match action.as_str() {
                "probe" => return Ok(choice.into()),
                "restore" => {
                    source = rfd::FileDialog::new()
                        .set_title("Elegir respaldo de Effic Work")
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
        let (db, initial_clients) = upgrade::prepare_workspace(&base, source.as_deref())?;
        let arena = if environment == Environment::Laboratory {
            let directory = guard.child("Laboratorio", true)?;
            if initial_clients.is_empty() {
                directory.child("Estudio Demo", true)?;
            }
            directory.path
        } else {
            app_data
        };
        app.manage(data_guard);
        if environment == Environment::Operational { app.manage(OperationalDataGuard { _pin: guard }); }
        app.manage(Lab {
            environment,
            arena,
            db,
            scan: scan_access::ScanAccess::default(),
        });
        Ok("ready".into())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn update_state(
    _work: crate::update_guard::Work,
    lab: State<'_, Lab>,
    client: i64,
    job: i64,
    field: String,
    value: String,
) -> Result<()> {
    let _lease = lab.scan.write(client)?;
    let db = store::connect(&lab.db)?;
    store::update_state(&db, client, job, &field, &value)
}
#[tauri::command]
async fn check_folder(_work: crate::update_guard::Work, lab: State<'_, Lab>, client: i64, job: i64) -> Result<()> {
    inspect_folder(&lab, client, job)
}
fn inspect_folder(lab: &Lab, client: i64, job: i64) -> Result<()> {
    inventory::check_original(lab, client, job)
}

struct OperationalDataGuard { _pin: Dir }

fn main() {
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_some_and(|value| !value.is_empty()) {
        eprintln!("WEBVIEW2_USER_DATA_FOLDER impide aislar el perfil de Creative Workspace.");
        std::process::exit(3);
    }
    #[cfg(not(feature = "laboratory"))]
    if std::env::args_os().skip(1).any(|arg| matches!(arg.to_str(), Some("--laboratorio-supervisado" | "--validar-seguridad" | "--validar-papelera"))) {
        std::process::exit(2);
    }
    #[cfg(feature = "laboratory")]
    if std::env::args_os()
        .skip(1)
        .eq([std::ffi::OsString::from("--laboratorio-supervisado")])
    {
        let mut context = tauri::generate_context!();
        context.config_mut().app.windows[0].label = "laboratorio".into();
        context.config_mut().app.windows[0].title =
            "Effic Work · Laboratorio ficticio".into();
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
    #[cfg(feature = "laboratory")]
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
    #[cfg(feature = "laboratory")]
    if std::env::args_os()
        .skip(1)
        .eq([std::ffi::OsString::from("--validar-papelera")])
    {
        inventory::recycle_lab::interactive();
        return;
    }
    let mut context = tauri::generate_context!();
    if cfg!(feature = "laboratory") {
        context.config_mut().app.windows[0].label = "laboratorio-principal".into();
    }
    #[cfg(feature = "stable-updater")]
    {
        context.config_mut().app.windows[0].label = "actualizacion-estable".into();
    }
    #[cfg(feature = "update-acceptance")]
    {
        context.config_mut().app.windows[0].label = "actualizacion-prueba".into();
        let plugins = &mut context.config_mut().plugins.0;
        if let Some(input) = plugins.remove("updater") {
            plugins.insert("updater".into(), serde_json::json!({
                "pubkey": input.get("pubkey").and_then(|x| x.as_str()).unwrap_or_default(),
                "endpoints": input.get("endpoints"), "testCaPem": input.get("testCaPem"),
                "windows": {"installMode": "passive"}, "requireSignedVersion": true
            }));
        }
    }
    let builder = tauri::Builder::default()
        .manage(Mutex::new(()))
        .manage(PendingRoot::default());
    #[cfg(feature = "laboratory")]
    let builder = builder.manage(inventory::recycle_lab::supervised::Session::default());
    #[cfg(feature = "updater-core")]
    let builder = builder.manage(update_guard::Gate::default()).manage(updates::Service::default())
        .plugin(tauri_plugin_updater::Builder::new().build());
    builder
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
            inventory::cleanup::cleanup_decision,
            inventory::cleanup::cleanup_cancel,
            #[cfg(feature = "laboratory")] inventory::cleanup::open_recycle_bin,
            #[cfg(feature = "laboratory")] inventory::recycle_lab::launch_lab,
            #[cfg(feature = "laboratory")] inventory::recycle_lab::supervised::supervised_lab,
            #[cfg(feature = "laboratory")] inventory::recycle_lab::supervised::previous_attempts,
            inventory::storage_children,
            inventory::storage_assessment,
            inventory::storage_list,
            inventory::storage_scan,
            inventory::storage_cancel,
            inventory::storage_protect,
            inventory::storage_open,
            initialize,
            settings_info,
            #[cfg(feature = "updater-core")] updates::update_status,
            #[cfg(feature = "updater-core")] updates::update_check,
            #[cfg(feature = "updater-core")] updates::update_download,
            #[cfg(feature = "updater-core")] updates::update_prepare,
            #[cfg(feature = "updater-core")] updates::update_cancel_preparation,
            #[cfg(feature = "updater-core")] updates::update_install,
            #[cfg(feature = "updater-core")] updates::update_review_begin,
            #[cfg(feature = "updater-core")] updates::update_review_end,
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
            open_job,
            folder_path
        ])
        .run(context)
        .expect("Error al iniciar Creative Workspace");
}

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod fsops;
mod store;
#[cfg(test)]
mod tests;

use std::{fs, path::PathBuf, process::Command, sync::Mutex};
use tauri::{Manager, State};
use fsops::{Dir, Result, Size};

struct Lab { arena: PathBuf, db: PathBuf, scan: Mutex<()>, provision: Mutex<()> }
impl Lab {
    fn folders(&self, job: i64, create: bool) -> Result<[Dir;4]> {
        let (root,day,name) = store::location(&store::connect(&self.db)?,job)?;
        let arena = Dir::pin(&self.arena)?;
        let client = arena.child(&root,false)?;
        let date = client.child(&day,create)?;
        let folder = date.child(&name,create)?;
        Ok([arena,client,date,folder])
    }
    fn provision(&self, job: i64) -> Result<()> {
        let _lock = self.provision.lock().map_err(|_| "Error de sincronización")?;
        let outcome = self.folders(job,true).map(|_| ());
        store::finish(&store::connect(&self.db)?,job,&outcome)?;
        outcome
    }
}
#[tauri::command]
async fn clients(lab: State<'_, Lab>) -> Result<Vec<store::Client>> {
    store::clients(&store::connect(&lab.db)?)
}
#[tauri::command]
async fn jobs(lab: State<'_, Lab>, client: i64) -> Result<Vec<store::Job>> {
    store::jobs(&store::connect(&lab.db)?,client)
}
#[tauri::command]
async fn pick_root(lab: State<'_, Lab>) -> Result<Option<String>> {
    let arena = lab.arena.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = Dir::pin(&arena)?;
        let picked = rfd::FileDialog::new().set_directory(&arena)
            .set_title("Crea o selecciona una carpeta vacía en Laboratorio").pick_folder();
        picked.map(|p| fsops::selected(&arena,&p)).transpose()
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn create_client(lab: State<'_, Lab>, name: String, root: String) -> Result<i64> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 90 || name.chars().any(char::is_control) {
        return Err("Escribe un nombre de cliente de 1 a 90 caracteres.".into());
    }
    let arena = Dir::pin(&lab.arena)?;
    let folder = arena.child(&root,false)?;
    if fs::read_dir(&folder.path).map_err(|e| e.to_string())?.next().is_some() {
        return Err("Selecciona una raíz ficticia vacía.".into());
    }
    store::add_client(&store::connect(&lab.db)?,name,&root)
}
#[tauri::command]
async fn register_job(lab: State<'_, Lab>, client: i64, name: String) -> Result<i64> {
    let day = chrono::Local::now().format("%m-%d-%y").to_string();
    let id = store::register(&store::connect(&lab.db)?,client,&day,fsops::name(&name)?)?;
    lab.provision(id)?;
    Ok(id)
}
#[tauri::command]
async fn retry_job(lab: State<'_, Lab>, job: i64) -> Result<()> { lab.provision(job) }

#[tauri::command]
async fn scan_job(app: tauri::AppHandle, job: i64) -> Result<Size> {
    tauri::async_runtime::spawn_blocking(move || {
        let lab = app.state::<Lab>();
        let _scan = lab.scan.try_lock().map_err(|_| "Hay un escaneo en curso.")?;
        let paths = lab.folders(job,false)?;
        fsops::measure(&paths[3])
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn open_job(lab: State<'_, Lab>, job: i64) -> Result<()> {
    let paths = lab.folders(job,false)?;
    let windows = std::env::var_os("SystemRoot").ok_or("Falta SystemRoot")?;
    Command::new(PathBuf::from(windows).join("explorer.exe")).arg(&paths[3].path)
        .spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default().setup(|app| {
        let base = app.path().app_local_data_dir()?;
        fs::create_dir_all(&base)?;
        let base_guard = Dir::pin(&base).map_err(std::io::Error::other)?;
        let arena = base_guard.child("Laboratorio",true).map_err(std::io::Error::other)?;
        // One empty option for the first workspace. Other roots are created in the picker.
        let db = base.join("workspace.sqlite3");
        if !db.try_exists()? {
            arena.child("Estudio Demo",true).map_err(std::io::Error::other)?;
        }
        store::init(&db).map_err(std::io::Error::other)?;
        app.manage(base_guard);
        app.manage(Lab { arena: arena.path, db, scan: Mutex::new(()), provision: Mutex::new(()) });
        Ok(())
    }).invoke_handler(tauri::generate_handler![clients,jobs,pick_root,create_client,register_job,retry_job,scan_job,open_job])
      .run(tauri::generate_context!()).expect("Error al iniciar Creative Workspace");
}

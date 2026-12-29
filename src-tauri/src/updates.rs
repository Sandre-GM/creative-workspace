use crate::{
    fsops::{Dir, Result},
    update_guard::{Gate, Lease},
    upgrade, Lab,
};
use reqwest::{redirect::Policy, Url};
#[cfg(feature = "update-acceptance")]
use reqwest::Certificate;
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::PathBuf,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ,
};

const RECEIPT: &str = "update-transfer.json";
#[cfg(feature = "update-acceptance")]
const BIN: &str = "CreativeWorkspace-Actualizacion-Prueba.exe";
#[cfg(feature = "update-acceptance")]
const ASSET: &str = "/cw-update-acceptance-x64-setup.exe";
#[cfg(feature = "update-acceptance")]
const PROFILE: &str = "org.creativeworkspace.update-acceptance";
#[cfg(feature = "stable-updater")]
const BIN: &str = "CreativeWorkspace.exe";
#[cfg(feature = "stable-updater")]
const PROFILE: &str = "org.creativeworkspace.app";
#[cfg(feature = "stable-updater")]
const RELEASES: &str = "https://github.com/Sandre-GM/creative-workspace/releases";
const TIMEOUT: Duration = Duration::from_secs(120);

pub(crate) struct Profile {
    _instance: File,
    _base: Dir,
    pub(crate) completed: Option<String>,
}

impl Profile {
    pub(crate) fn open(base: &Dir, version: &semver::Version) -> Result<Self> {
        let instance = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .share_mode(0)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(base.path.join("update-instance.lock"))
            .map_err(|_| {
                "El perfil activo ya está abierto o su bloqueo no está disponible."
            })?;
        let meta = instance.metadata().map_err(|e| e.to_string())?;
        if !meta.is_file() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err("El bloqueo del perfil debe ser un archivo ordinario.".into());
        }
        let receipt_path = base.path.join(RECEIPT);
        let completed = if upgrade::database_exists(&receipt_path)? {
            let file = upgrade::pin_database(&receipt_path, FILE_SHARE_READ)?;
            let receipt: Receipt =
                serde_json::from_reader(file.take(2048)).map_err(|e| e.to_string())?;
            if receipt.version != version.to_string() {
                return Err("Hay un traspaso de actualización pendiente. Comprueba el instalador antes de reabrir el perfil.".into());
            }
            // NSIS puede haberse detenido después de copiar el binario y antes
            // de registrar la versión. Mantener el comprobante para la reparación.
            let installation = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
                .open_subkey(format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{PROFILE}"))
                .map_err(|_| "Falta el registro de instalación. Reinstala la versión esperada.")?;
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let parent = exe.parent().ok_or("No se pudo identificar la instalación.")?;
            if parent.file_name() != Some(std::ffi::OsStr::new(PROFILE))
                || exe != parent.join(BIN)
                || installation.get_value::<String, _>("DisplayVersion").ok().as_ref() != Some(&receipt.version)
                || installation.get_value::<String, _>("MainBinaryName").as_deref().ok() != Some(BIN)
                || installation.get_value::<String, _>("InstallLocation").ok() != Some(format!("\"{}\"", parent.display()))
            {
                return Err("La instalación quedó incompleta. Cierra la aplicación y reinstala la versión esperada. Se conservan los datos y el respaldo.".into());
            }
            let backup = base.child("respaldos-actualizacion", false)?;
            if !receipt.backup.starts_with("pre-update-") || !receipt.backup.ends_with(".sqlite3") {
                return Err("El comprobante de respaldo no es válido.".into());
            }
            let backup = backup.path.join(crate::fsops::component(&receipt.backup)?);
            let active = base.path.join(upgrade::ACTIVE);
            let _pin = upgrade::pin_database(&active, FILE_SHARE_READ)?;
            upgrade::verify_update_snapshot(&active, &backup)?;
            fs::remove_file(receipt_path).map_err(|e| e.to_string())?;
            Some(receipt.version)
        } else {
            None
        };
        Ok(Self {
            _instance: instance,
            _base: Dir::pin_app_data(&base.path)?,
            completed,
        })
    }
}

#[derive(Deserialize, Serialize)]
struct Receipt {
    version: String,
    backup: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Trust {
    endpoints: Vec<Url>,
    pubkey: String,
    #[cfg(feature = "update-acceptance")]
    test_ca_pem: String,
}

#[cfg(feature = "update-acceptance")]
fn endpoint(url: &Url, path: &str) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("127.0.0.1")
        && url.port().is_some()
        && url.path() == path
        && url.query().is_none()
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none()
}

impl Trust {
    fn read(app: &AppHandle) -> Option<Self> {
        let trust: Self =
            serde_json::from_value(app.config().plugins.0.get("updater")?.clone()).ok()?;
        #[cfg(feature = "stable-updater")]
        return (app.config().identifier == PROFILE
            && trust.pubkey == include_str!("../stable.pub").trim()
            && trust.endpoints.len() == 1
            && trust.endpoints[0].as_str() == format!("{RELEASES}/latest/download/latest.json"))
            .then_some(trust);
        #[cfg(feature = "update-acceptance")]
        (app.config().identifier == PROFILE
            && !trust.pubkey.is_empty()
            && trust.endpoints.len() == 1
            && endpoint(&trust.endpoints[0], "/latest.json")
            && Certificate::from_pem(trust.test_ca_pem.as_bytes()).is_ok())
        .then_some(trust)
    }
}

pub(crate) fn enabled(app: &AppHandle) -> bool {
    Trust::read(app).is_some()
}

#[derive(Clone, Serialize)]
pub(crate) struct Release {
    id: u32,
    version: String,
    notes: Option<String>,
}

struct Package {
    release: Release,
    update: Update,
    bytes: Option<Vec<u8>>,
}
struct Preparation {
    package: Package,
    backup: PathBuf,
    _reservation: Lease,
}

#[derive(Clone, Serialize)]
#[serde(tag = "stage", rename_all = "camelCase")]
pub(crate) enum View {
    Unchecked,
    Checking,
    Current,
    Available {
        release: Release,
    },
    Downloading {
        release: Release,
        received: usize,
        total: Option<u64>,
    },
    Verifying {
        release: Release,
    },
    Ready {
        release: Release,
    },
    Preparing {
        release: Release,
    },
    Prepared {
        release: Release,
    },
    Installing {
        release: Release,
    },
    Error {
        detail: String,
        release: Option<Release>,
        retry: &'static str,
    },
}

#[derive(Default)]
pub(crate) struct Service(Mutex<Session>);

struct Session {
    view: View,
    package: Option<Package>,
    prepared: Option<Preparation>,
    next: u32,
}
impl Default for Session {
    fn default() -> Self {
        Self {
            view: View::Unchecked,
            package: None,
            prepared: None,
            next: 0,
        }
    }
}

impl Service {
    fn lock(&self) -> std::sync::MutexGuard<'_, Session> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn publish(&self, view: View, progress: &Channel<View>) {
        self.lock().view = view.clone();
        let _ = progress.send(view);
    }
}

fn failure(detail: String, release: Option<Release>, retry: &'static str) -> View {
    View::Error {
        detail,
        release,
        retry,
    }
}

#[tauri::command]
pub(crate) fn update_status(service: State<'_, Service>) -> View {
    service.lock().view.clone()
}

#[tauri::command]
pub(crate) async fn update_check(
    app: AppHandle,
    service: State<'_, Service>,
    _lab: State<'_, Lab>,
) -> Result<View> {
    let _trust = Trust::read(&app)
        .ok_or("El servicio de actualizaciones no está configurado para este perfil.")?;
    #[cfg(feature = "update-acceptance")]
    let url = _trust.endpoints[0].clone();
    #[cfg(feature = "update-acceptance")]
    let cert = Certificate::from_pem(_trust.test_ca_pem.as_bytes()).map_err(|e| e.to_string())?;
    let id = {
        let mut state = service.lock();
        if matches!(
            state.view,
            View::Checking
                | View::Downloading { .. }
                | View::Verifying { .. }
                | View::Preparing { .. }
                | View::Prepared { .. }
                | View::Installing { .. }
        ) {
            return Err("Ya hay una operación de actualización en curso.".into());
        }
        state.next = state
            .next
            .checked_add(1)
            .ok_or("Agotaste las comprobaciones de la sesión.")?;
        state.package = None;
        state.view = View::Checking;
        state.next
    };
    let result = async {
        let updater = app
            .updater_builder()
            .no_proxy()
            .timeout(TIMEOUT)
            .target("windows-x86_64")
            .version_comparator(|current, release| {
                release.version.pre.is_empty() && release.version.build.is_empty() && release.version > current
            })
            .configure_client(move |client| {
                #[cfg(feature = "stable-updater")]
                return client.https_only(true).timeout(TIMEOUT).redirect(Policy::custom(|attempt| {
                    let next = attempt.url();
                    let approved = match next.host_str() {
                        Some("github.com") => next.path().starts_with("/Sandre-GM/creative-workspace/releases/download/"),
                        Some("release-assets.githubusercontent.com") => true,
                        _ => false,
                    };
                    if approved && next.scheme() == "https" && next.port().is_none()
                        && next.username().is_empty() && next.password().is_none()
                        && attempt.previous().len() < 5 {
                        attempt.follow()
                    } else {
                        attempt.error("Redirección de actualización rechazada")
                    }
                }));
                #[cfg(feature = "update-acceptance")]
                client
                    .tls_certs_only([cert.clone()])
                    .redirect(Policy::none())
                    .timeout(TIMEOUT)
            })
            .build()
            .map_err(|e| e.to_string())?;
        let Some(update) = updater.check().await.map_err(|_| {
            "Servicio no disponible. Comprueba la conexión o vuelve a intentarlo cuando haya una publicación accesible."
                .to_string()
        })? else {
            return Ok::<_, String>(None);
        };
        #[cfg(feature = "stable-updater")]
        {
            let version = &update.version;
            let asset = format!("{RELEASES}/download/v{version}/Creative-Workspace_{version}_x64-setup.exe");
            if update.download_url.as_str() != asset {
                return Err("El instalador no corresponde a la publicación oficial.".into());
            }
        }
        #[cfg(feature = "update-acceptance")]
        if !endpoint(&update.download_url, ASSET) || update.download_url.origin() != url.origin() {
            return Err(
                "El manifiesto apunta a un instalador ajeno al perfil activo.".into(),
            );
        }
        let release = Release {
            id,
            version: update.version.clone(),
            notes: update
                .body
                .as_ref()
                .map(|notes| notes.chars().take(12000).collect()),
        };
        Ok(Some(Package {
            release,
            update,
            bytes: None,
        }))
    }
    .await;
    let mut state = service.lock();
    state.view = match result {
        Ok(None) => View::Current,
        Ok(Some(package)) => {
            let release = package.release.clone();
            state.package = Some(package);
            View::Available { release }
        }
        Err(error) => failure(
            format!("Error al buscar actualizaciones. {error}"),
            None,
            "check",
        ),
    };
    Ok(state.view.clone())
}

#[tauri::command]
pub(crate) async fn update_download(
    service: State<'_, Service>,
    id: u32,
    progress: Channel<View>,
) -> Result<View> {
    let mut package = {
        let mut state = service.lock();
        let package = state
            .package
            .take_if(|p| p.release.id == id && p.bytes.is_none())
            .ok_or("La actualización seleccionada ya no admite descarga.")?;
        state.view = View::Downloading {
            release: package.release.clone(),
            received: 0,
            total: None,
        };
        package
    };
    let release = package.release.clone();
    let mut received = 0;
    let mut last = None::<Instant>;
    let result = package
        .update
        .download(
            |chunk, total| {
                received += chunk;
                if last.is_none_or(|instant| instant.elapsed() >= Duration::from_millis(100))
                    || total == Some(received as u64)
                {
                    last = Some(Instant::now());
                    service.publish(
                        View::Downloading {
                            release: release.clone(),
                            received,
                            total,
                        },
                        &progress,
                    );
                }
            },
            || {
                service.publish(
                    View::Verifying {
                        release: release.clone(),
                    },
                    &progress,
                )
            },
        )
        .await;
    let mut state = service.lock();
    state.view = match result {
        Ok(bytes) if bytes.starts_with(b"MZ") => {
            package.bytes = Some(bytes);
            View::Ready { release }
        }
        Ok(_) => failure(
            "El paquete firmado no tiene formato de instalador Windows.".into(),
            Some(release),
            "download",
        ),
        Err(_) => {
            let prefix = if matches!(state.view, View::Verifying { .. }) {
                "No se pudo verificar la autenticidad del paquete."
            } else {
                "No se pudo completar la descarga."
            };
            failure(prefix.to_string(), Some(release), "download")
        }
    };
    state.package = Some(package);
    Ok(state.view.clone())
}

#[tauri::command]
pub(crate) async fn update_prepare(
    app: AppHandle,
    service: State<'_, Service>,
    gate: State<'_, Gate>,
    lab: State<'_, Lab>,
    id: u32,
) -> Result<View> {
    let reservation = gate.reserve()?;
    let package = {
        let mut state = service.lock();
        let package = state
            .package
            .take_if(|p| p.release.id == id && p.bytes.is_some())
            .ok_or("Selecciona primero un paquete verificado.")?;
        state.view = View::Preparing {
            release: package.release.clone(),
        };
        package
    };
    let release = package.release.clone();
    let version = app.package_info().version.clone();
    let data = lab.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Service>();
        let result = (|| {
            let candidate =
                semver::Version::parse(&package.release.version).map_err(|e| e.to_string())?;
            if candidate <= version || !candidate.pre.is_empty() || !enabled(&app) {
                return Err("La actualización ya no es aplicable.".into());
            }
            package
                .update
                .verify(package.bytes.as_ref().unwrap())
                .map_err(|e| e.to_string())?;
            let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
            #[cfg(feature = "stable-updater")]
            let base = base.join("Operativo");
            if data != base.join(upgrade::ACTIVE) {
                return Err("El respaldo debe pertenecer al perfil activo.".into());
            }
            let dir = Dir::pin_app_data(&base)?.child("respaldos-actualizacion", true)?;
            let names = fs::read_dir(&dir.path).map_err(|e| e.to_string())?;
            let mut count = 0;
            for entry in names {
                if entry
                    .map_err(|e| e.to_string())?
                    .file_name()
                    .to_string_lossy()
                    .starts_with("pre-update-")
                {
                    count += 1;
                }
            }
            if count >= 5 {
                return Err(
                    "Revisa los cinco respaldos existentes antes de crear otro.".into(),
                );
            }
            upgrade::update_snapshot(&data, &dir.path)
        })();
        let mut state = service.lock();
        state.view = match result {
            Ok(backup) => {
                state.prepared = Some(Preparation {
                    package,
                    backup,
                    _reservation: reservation,
                });
                View::Prepared { release }
            }
            Err(error) => {
                state.package = Some(package);
                failure(
                    format!("No se pudo preparar la instalación. {error}"),
                    Some(release),
                    "prepare",
                )
            }
        };
        state.view.clone()
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn update_cancel_preparation(service: State<'_, Service>, id: u32) -> Result<View> {
    let mut state = service.lock();
    let prepared = state
        .prepared
        .take_if(|p| p.package.release.id == id)
        .ok_or("La preparación ya no está disponible.")?;
    state.view = View::Ready {
        release: prepared.package.release.clone(),
    };
    state.package = Some(prepared.package);
    Ok(state.view.clone())
}

#[tauri::command]
pub(crate) async fn update_install(app: AppHandle, id: u32) -> Result<View> {
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Service>();
        let prepared = {
            let mut state = service.lock();
            let entry = state.prepared.take_if(|p| p.package.release.id == id).ok_or("Completa primero la preparación de este paquete.")?;
            state.view = View::Installing { release: entry.package.release.clone() };
            entry
        };
        let release = prepared.package.release.clone();
        let result = (|| {
            let lab = app.state::<Lab>();
            let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
            #[cfg(feature = "stable-updater")]
            let base = base.join("Operativo");
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            #[cfg(feature = "stable-updater")]
            let local = base.parent().and_then(|p| p.parent()).ok_or("Perfil operativo inesperado.")?;
            #[cfg(feature = "update-acceptance")]
            let local = base.parent().ok_or("El perfil no está bajo datos locales.")?;
            let programs = Dir::pin(&local.join("Programs"))?;
            let install_dir = programs.child(PROFILE, false)?;
            if !enabled(&app) || lab.db != base.join(upgrade::ACTIVE)
                || exe != install_dir.path.join(BIN) {
                return Err("Solo el ejecutable instalado del perfil activo puede iniciar el instalador.".into());
            }
            if rfd::MessageDialog::new().set_title("Instalar actualización de Effic Work")
                .set_description(format!("Instalar la versión {}. Effic Work se cerrará. La copia administrativa ya está verificada.", release.version))
                .set_buttons(rfd::MessageButtons::YesNo).show() != rfd::MessageDialogResult::Yes { return Ok(()); }
            let dir = Dir::pin_app_data(&base)?;
            let backups = dir.child("respaldos-actualizacion", false)?;
            if prepared.backup.parent() != Some(&backups.path) { return Err("El respaldo no pertenece a este perfil.".into()); }
            upgrade::verify_update_snapshot(&lab.db, &prepared.backup)?;
            let mut marker = tempfile::NamedTempFile::new_in(&dir.path).map_err(|e| e.to_string())?;
            serde_json::to_writer(&mut marker, &Receipt { version: release.version.clone(),
                backup: prepared.backup.file_name().and_then(|n| n.to_str()).ok_or("Nombre de respaldo inválido.")?.into() }).map_err(|e| e.to_string())?;
            marker.flush().map_err(|e| e.to_string())?;
            marker.as_file().sync_all().map_err(|e| e.to_string())?;
            let receipt_path = dir.path.join(RECEIPT);
            drop(marker.persist_noclobber(&receipt_path).map_err(|e| e.to_string())?);
            // Success on Windows hands off to NSIS and exits inside the plugin.
            let result = prepared.package.update.install(prepared.package.bytes.as_ref().unwrap()).map_err(|e| e.to_string());
            fs::remove_file(receipt_path).map_err(|e| e.to_string())?;
            result
        })();
        let mut state = service.lock();
        state.package = Some(prepared.package);
        state.view = match result {
            Ok(()) => View::Ready { release },
            Err(error) => failure(format!("No se pudo iniciar el instalador. {error}"), Some(release), "prepare"),
        };
        Ok(state.view.clone())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn update_review_begin(
    gate: State<'_, Gate>,
    _lab: State<'_, Lab>,
    client: i64,
) -> Result<u64> {
    gate.begin_review(client)
}

#[tauri::command]
pub(crate) fn update_review_end(gate: State<'_, Gate>, client: i64, id: u64) -> Result<()> {
    gate.finish_review(client, id)
}

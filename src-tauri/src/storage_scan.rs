//! Inventory metadata and optional content evidence for reviewed folders. No function in this module creates or moves files.
use crate::fsops::{Dir, Result};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io,
    os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    },
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use windows_sys::Win32::Storage::FileSystem::{
    GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
};

pub fn checkpoint(cancel: &AtomicBool) -> Result<()> {
    if cancel.load(Ordering::Acquire) {
        Err("Análisis cancelado. Se conserva el inventario anterior.".into())
    } else {
        Ok(())
    }
}
pub fn unsafe_attrs(attrs: u32) -> bool {
    attrs & (0x400 | 0x1000 | 0x40000 | 0x400000 | 0x80000 | 0x100000) != 0
}
pub fn cloud_path(path: &Path) -> bool {
    let names = [
        "onedrive",
        "dropbox",
        "google drive",
        "icloud drive",
        "iclouddrive",
        "googledrive",
    ];
    path.components().any(|part| {
        let name = part.as_os_str().to_string_lossy().to_lowercase();
        names
            .iter()
            .any(|n| name == *n || name.starts_with(&format!("{n} - ")))
    })
}
fn registry_error(stage: &str, e: io::Error) -> String {
    format!(
        "Consulta de sincronización · {stage} · Win32 {}. Comprueba los permisos del perfil.",
        e.raw_os_error().unwrap_or(0)
    )
}
#[derive(Default)]
pub struct SyncRoots(Vec<std::path::PathBuf>);
impl SyncRoots {
    pub fn read() -> Result<Self> {
        Self::registry().or_else(|registry| {
            Self::provider_catalog().map_err(|catalog| format!("{registry} {catalog}"))
        })
    }
    // Microsoft's provider catalog includes legacy roots. Require every folder's path.
    fn provider_catalog() -> Result<Self> {
        use windows::{
            core::{factory, Interface, Type},
            Storage::Provider::{
                IStorageProviderSyncRootManagerStatics, StorageProviderSyncRootInfo,
                StorageProviderSyncRootManager,
            },
            Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
        };
        let roots = std::thread::Builder::new()
            .spawn(|| {
                unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|e| e.code())?;
                let result = (|| -> windows::core::Result<Vec<std::path::PathBuf>> {
                    // The projected static method caches its factory across RoUninitialize.
                    // Keep this interface and everything it returns within this worker.
                    let manager: IStorageProviderSyncRootManagerStatics =
                        factory::<StorageProviderSyncRootManager, _>()?;
                    let all: windows_collections::IVectorView<StorageProviderSyncRootInfo> = unsafe {
                        // The ABI returns one owned IVectorView on success.
                        let mut view = std::ptr::null_mut();
                        (manager.vtable().GetCurrentSyncRoots)(manager.as_raw(), &mut view).ok()?;
                        Type::from_abi(view)?
                    };
                    let mut roots = Vec::new();
                    for index in 0..all.Size()? {
                        let path = all.GetAt(index)?.Path()?.Path()?;
                        roots.push(std::path::PathBuf::from(path.to_os_string()));
                    }
                    Ok(roots)
                })().map_err(|e| e.code());
                unsafe { RoUninitialize() };
                result
            })
            .map_err(|_| "No se pudo iniciar la consulta del catálogo.")?
            .join()
            .map_err(|_| "Catálogo de proveedores interrumpido.")?
            .map_err(|e| {
                format!(
                    "Catálogo WinRT de raíces sincronizadas · HRESULT 0x{:08X}.",
                    e.0 as u32
                )
            })?;
        let mut roots = roots;
        roots.extend(Self::environment());
        if roots.iter().any(|p| !p.is_absolute()) {
            return Err("Catálogo con una raíz desconocida.".into());
        }
        Ok(Self(roots.iter().map(|p| fold(p)).collect()))
    }
    fn environment() -> Vec<std::path::PathBuf> {
        ["OneDrive", "OneDriveCommercial", "OneDriveConsumer"]
            .into_iter()
            .filter_map(std::env::var_os)
            .map(std::path::PathBuf::from)
            .collect()
    }
    fn registry() -> Result<Self> {
        use winreg::{
            enums::{HKEY_LOCAL_MACHINE, KEY_ENUMERATE_SUB_KEYS, KEY_QUERY_VALUE},
            RegKey,
        };
        let machine = RegKey::predef(HKEY_LOCAL_MACHINE);
        let key = machine
            .open_subkey_with_flags(
                r"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\SyncRootManager",
                KEY_ENUMERATE_SUB_KEYS,
            )
            .map_err(|e| registry_error("abrir catálogo de proveedores", e))?;
        let mut roots = Self::environment();
        for name in key.enum_keys() {
            let provider = name.map_err(|e| registry_error("enumerar proveedores", e))?;
            let users = match key
                .open_subkey_with_flags(format!(r"{provider}\UserSyncRoots"), KEY_QUERY_VALUE)
            {
                Ok(key) => key,
                Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
                Err(e) => return Err(registry_error("abrir UserSyncRoots", e)),
            };
            for value in users.enum_values() {
                let (name, _) = value.map_err(|e| registry_error("enumerar raíces", e))?;
                let dir: String = users
                    .get_value(name)
                    .map_err(|e| registry_error("leer raíz", e))?;
                let path = std::path::PathBuf::from(dir);
                if !path.is_absolute() {
                    return Err("Raíz sincronizada sin resolver.".into());
                }
                roots.push(path);
            }
        }
        Ok(Self(roots.into_iter().map(|p| fold(&p)).collect()))
    }
    pub fn contains(&self, path: &Path) -> bool {
        let path = fold(path);
        self.0.iter().any(|r| path.starts_with(r))
    }
}
fn fold(p: &Path) -> std::path::PathBuf {
    std::path::PathBuf::from(
        p.to_string_lossy()
            .trim_start_matches(r"\\?\")
            .to_uppercase(),
    )
}

const MARKERS: [&str; 4] = [".dropbox", ".dropbox.cache", ".stfolder", ".sync"];
pub fn check_markers(path: &Path) -> Result<()> {
    for marker in MARKERS {
        match fs::symlink_metadata(path.join(marker)) {
            Ok(_) => return Err("Marcador de sincronización en la ruta.".into()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(())
}
pub fn safe_ancestors(path: &Path, roots: &SyncRoots) -> Result<()> {
    if cloud_path(path) || roots.contains(path) {
        return Err("Ubicación sincronizada.".into());
    }
    for p in path.ancestors().collect::<Vec<_>>().into_iter().rev() {
        let meta = fs::symlink_metadata(p).map_err(|e| e.to_string())?;
        if unsafe_attrs(meta.file_attributes()) {
            return Err("Punto de reanálisis o almacenamiento remoto.".into());
        }
    }
    Ok(())
}
#[derive(Default, PartialEq)]
pub struct Measure {
    pub bytes: i64,
    pub files: i64,
    pub skipped: i64,
    pub newest: i64,
    pub risk: String,
    fingerprint: u64,
    pub digest: Option<String>,
}
impl Measure {
    fn skip(&mut self, why: &str) {
        self.skipped += 1;
        if self.risk.is_empty() {
            self.risk = why.into();
        }
    }
    fn stamp(&mut self, path: &Path, meta: &fs::Metadata, identity: (u32, u64)) {
        let time = meta.last_write_time();
        self.newest = self
            .newest
            .max((time.max(meta.creation_time()) / 10_000) as i64 - 11644473600000);
        let mut h = DefaultHasher::new();
        (path, time, meta.len(), identity, meta.file_attributes()).hash(&mut h);
        self.fingerprint ^= h.finish();
    }
}
pub(crate) fn identity(file: &fs::File) -> io::Result<((u32, u64), u32)> {
    let mut info = std::mem::MaybeUninit::<BY_HANDLE_FILE_INFORMATION>::uninit();
    // The handle stays owned by file, and Win32 initializes the entire output on success.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), info.as_mut_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let info = unsafe { info.assume_init() };
    Ok((
        (
            info.dwVolumeSerialNumber,
            (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow),
        ),
        info.nNumberOfLinks,
    ))
}
pub(crate) fn confirm_location(file: &fs::File, expected: &Path) -> Result<()> {
    use windows_sys::Win32::Storage::FileSystem::GetFinalPathNameByHandleW;
    let mut buffer = vec![0u16; 32768];
    // The pinned handle stays open; the returned length excludes the terminating NUL on success.
    let length = unsafe {
        GetFinalPathNameByHandleW(
            file.as_raw_handle(),
            buffer.as_mut_ptr(),
            buffer.len() as u32,
            0,
        )
    } as usize;
    if length == 0 || length >= buffer.len() {
        return Err("No se pudo resolver la ubicación física.".into());
    }
    let real =
        String::from_utf16(&buffer[..length]).map_err(|_| "Ruta física no representable.")?;
    let expected = expected
        .to_str()
        .ok_or("Ruta no representable.")?
        .trim_start_matches(r"\\?\");
    if !real
        .strip_prefix(r"\\?\")
        .is_some_and(|p| p.eq_ignore_ascii_case(expected))
        || fs::canonicalize(expected).map_err(|e| e.to_string())? != Path::new(&real)
    {
        return Err("La ruta física del objeto no coincide con su ubicación registrada.".into());
    }
    Ok(())
}
fn visit(
    dir: &Dir,
    depth: u32,
    cancel: &AtomicBool,
    roots: &SyncRoots,
    m: &mut Measure,
    mut hashes: Option<&mut Vec<[u8; 32]>>,
) -> Result<()> {
    checkpoint(cancel)?;
    let meta = fs::symlink_metadata(&dir.path).map_err(|e| e.to_string())?;
    if unsafe_attrs(meta.file_attributes()) || cloud_path(&dir.path) || roots.contains(&dir.path) {
        m.skip("Carpeta sincronizada o especial.");
        return Ok(());
    }
    m.stamp(
        &dir.path,
        &meta,
        identity(dir.handle()).map_err(|e| e.to_string())?.0,
    );
    if let Some(h) = hashes.as_deref_mut() {
        confirm_location(dir.handle(), &dir.path)?;
        let mut sha = Sha256::new();
        sha.update(format!(
            "dir:{:?}:{:?}",
            dir.path,
            identity(dir.handle()).map_err(|e| e.to_string())?.0
        ));
        h.push(sha.finalize().into());
    }
    for item in fs::read_dir(&dir.path).map_err(|e| e.to_string())? {
        checkpoint(cancel)?;
        let Ok(entry) = item else {
            m.skip("Entrada inaccesible.");
            continue;
        };
        let filename = entry.file_name();
        if filename
            .to_str()
            .is_none_or(|n| crate::fsops::component(n).is_err())
        {
            m.skip("Nombre de entrada no admitido.");
            continue;
        }
        let path = entry.path();
        if MARKERS
            .iter()
            .any(|m| entry.file_name().eq_ignore_ascii_case(*m))
        {
            m.skip("Marcador de sincronización.");
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&path) else {
            m.skip("Entrada renombrada o inaccesible.");
            continue;
        };
        if unsafe_attrs(meta.file_attributes()) || cloud_path(&path) {
            m.skip("Enlace, marcador remoto o sincronización.");
            continue;
        }
        if meta.is_dir() {
            if depth >= 64 {
                m.skip("Límite de profundidad.");
                continue;
            }
            match Dir::pin(&path)
                .and_then(|d| visit(&d, depth + 1, cancel, roots, m, hashes.as_deref_mut()))
            {
                Ok(()) => (),
                Err(_) => {
                    checkpoint(cancel)?;
                    m.skip("Subcarpeta inaccesible.");
                }
            }
        } else if meta.is_file() {
            // Request read sharing checks, without reading the content or recalling remote data.
            let file = fs::OpenOptions::new()
                .access_mode(if hashes.is_some() { 0x80000000 } else { 0x81 })
                .custom_flags(0x00200000 | 0x00100000)
                .share_mode(1)
                .open(&path);
            let Ok((mut file, current, (id, links))) = file.and_then(|f| {
                let meta = f.metadata()?;
                let id = identity(&f)?;
                Ok((f, meta, id))
            }) else {
                m.skip("Archivo bloqueado o inaccesible.");
                continue;
            };
            if !current.is_file() || unsafe_attrs(current.file_attributes()) || links != 1 {
                m.skip("Archivo compartido, especial o cambiado.");
                continue;
            }
            if let Some(h) = hashes.as_deref_mut() {
                confirm_location(&file, &path)?;
                let mut sha = Sha256::new();
                sha.update(format!(
                    "file:{path:?}:{id:?}:{}:{}:",
                    current.last_write_time(),
                    current.len()
                ));
                let mut buffer = [0u8; 65536];
                loop {
                    checkpoint(cancel)?;
                    let n = file.read(&mut buffer).map_err(|e| e.to_string())?;
                    if n == 0 {
                        break;
                    }
                    sha.update(&buffer[..n]);
                }
                h.push(sha.finalize().into());
            }
            m.stamp(&path, &current, id);
            m.bytes = m
                .bytes
                .checked_add(i64::try_from(current.len()).map_err(|_| "Tamaño fuera de rango")?)
                .ok_or("Tamaño fuera de rango")?;
            m.files += 1;
        } else {
            m.skip("Tipo de entrada desconocido.");
        }
    }
    Ok(())
}
pub fn measure(dir: &Dir, cancel: &AtomicBool, roots: &SyncRoots) -> Result<Measure> {
    compare_passes(|| {
        let mut m = Measure::default();
        visit(dir, 0, cancel, roots, &mut m, None)?;
        Ok(m)
    })
}
pub fn evidence(dir: &Dir, cancel: &AtomicBool, roots: &SyncRoots) -> Result<Measure> {
    compare_passes(|| {
        let mut m = Measure::default();
        let mut entries = Vec::new();
        visit(dir, 0, cancel, roots, &mut m, Some(&mut entries))?;
        entries.sort_unstable();
        let mut sha = Sha256::new();
        for entry in entries {
            sha.update(entry);
        }
        if m.skipped == 0 {
            m.digest = Some(
                sha.finalize()
                    .iter()
                    .map(|byte| format!("{byte:02x}"))
                    .collect(),
            );
        }
        Ok(m)
    })
}
fn compare_passes(mut pass: impl FnMut() -> Result<Measure>) -> Result<Measure> {
    let first = pass()?;
    if first.skipped == 0 {
        let mut second = pass()?;
        if first != second {
            second.skip("El contenido cambió durante el análisis.");
            return Ok(second);
        }
    }
    Ok(first)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_provider_catalog_survives_repeated_apartment_shutdown() {
        // Bypass the registry fast path so each read exercises the WinRT worker.
        for _ in 0..3 {
            let roots = SyncRoots::provider_catalog().unwrap();
            assert!(roots.0.iter().all(|path| path.is_absolute()));
        }
    }

    #[test]
    fn reparse_and_cloud_attributes_block_even_when_combined_with_directory() {
        for special in [0x400, 0x1000, 0x40000, 0x400000, 0x80000, 0x100000] {
            assert!(unsafe_attrs(0x10 | special));
        }
        assert!(!unsafe_attrs(0x10));
    }
    #[test]
    fn concurrent_change_or_interruption_between_passes() {
        let mut count = 0;
        let m = compare_passes(|| {
            count += 1;
            Ok(Measure {
                fingerprint: count,
                ..Default::default()
            })
        })
        .unwrap();
        assert_eq!(m.skipped, 1);
        assert!(m.risk.contains("cambió"));
        let cancel = AtomicBool::new(false);
        assert!(compare_passes(|| {
            checkpoint(&cancel)?;
            cancel.store(true, Ordering::Release);
            Ok(Measure::default())
        })
        .is_err());
    }
}

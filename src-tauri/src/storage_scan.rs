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
            .any(|n| name == *n || name.strip_prefix(n).is_some_and(|tail| tail.starts_with(" - ")))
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
        if self.0.is_empty() { return false; }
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
    pub omissions: Vec<(String, String)>,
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
    fn omit(&mut self, base: &Path, path: &Path, why: &str) {
        self.skip(why);
        if self.omissions.len() < 16 {
            if let Ok(relative) = path.strip_prefix(base) {
                self.omissions.push((relative.display().to_string(), why.into()));
            }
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
// Entries originate in read_dir on a pinned parent. Reject ambiguous Win32
// spellings and path syntax; external applications may use spaces and tildes.
pub(super) fn observed_component(name: &str) -> Result<()> {
    if !matches!(Path::new(name).components().next(),
        Some(std::path::Component::Normal(part)) if part == std::ffi::OsStr::new(name))
        || name.ends_with([' ', '.']) {
        return Err("Componente ambiguo para Windows.".into());
    }
    // Apply device and forbidden-character checks without administrative formatting rules.
    crate::fsops::windows_component(name)?;
    Ok(())
}

fn visit(
    base: &Path,
    buffer: &mut [u8],
    activity: &mut dyn FnMut(i64, i64, usize),
    dir: &Dir,
    depth: u32,
    cancel: &AtomicBool,
    roots: &SyncRoots,
    m: &mut Measure,
    mut hashes: Option<&mut Vec<[u8; 32]>>,
) -> Result<()> {
    #[cfg(test)]
    if depth == 0 {
        inspection_counts::count(if hashes.is_some() { 1 } else { 0 }, 1);
    }
    checkpoint(cancel)?;
    let meta = fs::symlink_metadata(&dir.path).map_err(|e| e.to_string())?;
    if unsafe_attrs(meta.file_attributes()) || cloud_path(&dir.path) || roots.contains(&dir.path) {
        m.omit(base, &dir.path, "Carpeta sincronizada o especial.");
        return Ok(());
    }
    let directory_id = identity(dir.handle()).map_err(|e| e.to_string())?.0;
    m.stamp(&dir.path, &meta, directory_id);
    if let Some(h) = hashes.as_deref_mut() {
        confirm_location(dir.handle(), &dir.path)?;
        let mut sha = Sha256::new();
        sha.update(format!(
            "dir:{:?}:{:?}",
            dir.path,
            directory_id
        ));
        h.push(sha.finalize().into());
    }
    'entries: for item in fs::read_dir(&dir.path).map_err(|e| e.to_string())? {
        checkpoint(cancel)?;
        let Ok(entry) = item else {
            m.omit(base, &dir.path, "No se pudo enumerar una entrada de este directorio.");
            continue;
        };
        let filename = entry.file_name();
        let path = entry.path();
        if let Err(reason) = filename.to_str().ok_or_else(|| "Nombre UTF-16 no representable.".to_owned())
            .and_then(observed_component) {
            m.omit(base, &path, &reason);
            continue;
        }
        if MARKERS
            .iter()
            .any(|m| entry.file_name().eq_ignore_ascii_case(*m))
        {
            m.omit(base, &path, "Marcador de sincronización.");
            continue;
        }
        let meta = match fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(error) => {
                m.omit(base, &path, &format!("No se pudieron leer los atributos. {error}"));
                continue;
            }
        };
        if unsafe_attrs(meta.file_attributes()) || cloud_path(&path) || roots.contains(&path) {
            m.omit(base, &path, "Enlace, marcador remoto o sincronización.");
            continue;
        }
        if meta.is_dir() {
            if depth >= 64 {
                m.omit(base, &path, "Límite de profundidad.");
                continue;
            }
            match Dir::pin(&path)
                .and_then(|d| visit(base, buffer, activity, &d, depth + 1, cancel, roots, m, hashes.as_deref_mut()))
            {
                Ok(()) => (),
                Err(reason) => {
                    checkpoint(cancel)?;
                    m.omit(base, &path, &format!("Subcarpeta inaccesible. {reason}"));
                }
            }
        } else if meta.is_file() {
            // Request read sharing checks, without reading the content or recalling remote data.
            let file = fs::OpenOptions::new()
                .access_mode(if hashes.is_some() { 0x80000000 } else { 0x81 })
                .custom_flags(0x00200000 | 0x00100000)
                .share_mode(1)
                .open(&path);
            let (mut file, current, (id, links)) = match file.and_then(|f| {
                let meta = f.metadata()?;
                let id = identity(&f)?;
                Ok((f, meta, id))
            }) {
                Ok(file) => file,
                Err(error) => {
                    m.omit(base, &path, &format!("Archivo bloqueado o inaccesible. {error}"));
                    continue;
                }
            };
            if links != 1 {
                m.omit(base, &path, "El archivo tiene varios enlaces físicos.");
                continue;
            }
            if !current.is_file() || unsafe_attrs(current.file_attributes()) {
                m.omit(base, &path, "El tipo o los atributos del archivo cambiaron.");
                continue;
            }
            if let Some(h) = hashes.as_deref_mut() {
                if let Err(reason) = confirm_location(&file, &path) {
                    m.omit(base, &path, &reason);
                    continue;
                }
                let mut sha = Sha256::new();
                sha.update(format!(
                    "file:{path:?}:{id:?}:{}:{}:",
                    current.last_write_time(),
                    current.len()
                ));
                loop {
                    checkpoint(cancel)?;
                    let n = match file.read(buffer) {
                        Ok(n) => n,
                        Err(error) => {
                            m.omit(base, &path, &format!("Lectura incompleta. {error}"));
                            continue 'entries;
                        }
                    };
                    if n == 0 {
                        break;
                    }
                    #[cfg(test)]
                    inspection_counts::count(2, n as u64);
                    sha.update(&buffer[..n]);
                    activity(m.files, m.bytes, n);
                }
                h.push(sha.finalize().into());
            }
            m.stamp(&path, &current, id);
            m.bytes = m
                .bytes
                .checked_add(i64::try_from(current.len()).map_err(|_| "Tamaño fuera de rango")?)
                .ok_or("Tamaño fuera de rango")?;
            m.files += 1;
            activity(m.files, m.bytes, 0);
        } else {
            m.omit(base, &path, "Tipo de entrada desconocido.");
        }
    }
    Ok(())
}
#[cfg(test)]
pub(super) mod inspection_counts {
    use std::cell::Cell;

    thread_local! { static COUNTS: Cell<[u64; 3]> = const { Cell::new([0; 3]) }; }

    pub fn count(index: usize, amount: u64) {
        COUNTS.with(|counts| {
            let mut values = counts.get();
            values[index] += amount;
            counts.set(values);
        });
    }

    pub fn take() -> [u64; 3] {
        COUNTS.with(|counts| counts.replace([0; 3]))
    }
}
pub fn measure(dir: &Dir, cancel: &AtomicBool, roots: &SyncRoots) -> Result<Measure> {
    observe(dir, cancel, roots, Inspection::Metadata, &mut |_, _, _| {})
}
pub fn evidence(dir: &Dir, cancel: &AtomicBool, roots: &SyncRoots) -> Result<Measure> {
    observe(dir, cancel, roots, Inspection::Evidence, &mut |_, _, _| {})
}
#[derive(Clone, Copy, PartialEq)]
pub enum Inspection { Metadata, Evidence, ScreenThenEvidence }
pub fn observe(dir: &Dir, cancel: &AtomicBool, roots: &SyncRoots, mode: Inspection,
    activity: &mut dyn FnMut(i64, i64, usize)) -> Result<Measure> {
    let mut metadata = || {
        let mut m = Measure::default();
        visit(&dir.path, &mut [], activity, dir, 0, cancel, roots, &mut m, None)?;
        Ok(m)
    };
    if mode == Inspection::Metadata { return compare_passes(metadata); }
    // A partial observation cannot yield evidence. Detect it before reading payloads.
    if mode == Inspection::ScreenThenEvidence {
        let preliminary = metadata()?;
        if preliminary.skipped > 0 { return Ok(preliminary); }
    }
    let mut buffer = vec![0; 65536];
    compare_passes(|| {
        let mut m = Measure::default();
        let mut entries = Vec::new();
        visit(&dir.path, &mut buffer, activity, dir, 0, cancel, roots, &mut m, Some(&mut entries))?;
        entries.sort_unstable();
        checkpoint(cancel)?;
        let mut sha = Sha256::new();
        for entry in entries {
            checkpoint(cancel)?;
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
            second.digest = None;
            return Ok(second);
        }
    }
    Ok(first)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn external_names_and_long_paths_preserve_precise_logical_sizes() {
        use std::io::Write;
        let tmp = tempfile::tempdir().unwrap();
        let mut parent = tmp.path().to_owned();
        for n in 0..12 {
            parent.push(format!("Subcarpeta de ilustración {n}"));
        }
        fs::create_dir_all(&parent).unwrap();
        let name = format!(" ~ boceto 漢字 {}.tmp", "é".repeat(145));
        assert!(crate::fsops::name(&name).is_err());
        let path = parent.join(&name);
        assert!(path.as_os_str().len() > 260);
        fs::OpenOptions::new().write(true).create_new(true).attributes(0x2 | 0x100)
            .open(&path).unwrap().write_all(&[9; 504]).unwrap();
        let dir = Dir::pin(tmp.path()).unwrap();
        let cancel = AtomicBool::new(false);
        let roots = SyncRoots::default();
        let m = evidence(&dir, &cancel, &roots).unwrap();
        assert_eq!((m.files, m.bytes, m.skipped), (1, 504, 0));
        assert!(m.digest.is_some());
        let _locked = fs::OpenOptions::new().write(true).share_mode(0).open(&path).unwrap();
        let mut read = 0;
        let m = observe(&dir, &cancel, &roots, Inspection::ScreenThenEvidence, &mut |_, _, n| read += n).unwrap();
        assert_eq!((m.skipped, read), (1, 0));
        assert_eq!(m.omissions[0].0, path.strip_prefix(tmp.path()).unwrap().display().to_string());
        assert!(m.omissions[0].1.contains("bloqueado") && m.digest.is_none());
    }

    #[test]
    fn depth_guard_marks_only_the_unvisited_subtree() {
        let tmp = tempfile::tempdir().unwrap();
        let mut leaf = tmp.path().to_owned();
        for _ in 0..65 { leaf.push("d"); }
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("profundo.bin"), [3; 8]).unwrap();
        fs::write(tmp.path().join("visible.bin"), [5; 4]).unwrap();
        let m = measure(&Dir::pin(tmp.path()).unwrap(), &AtomicBool::new(false), &SyncRoots::default()).unwrap();
        assert_eq!((m.files, m.bytes, m.skipped), (1, 4, 1));
        assert_eq!(m.omissions[0].0, leaf.strip_prefix(tmp.path()).unwrap().display().to_string());
    }

    #[test]
    fn cancellation_during_content_read_stops_before_the_next_block() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("Grande.bin"), vec![7; 2 * 1024 * 1024]).unwrap();
        let dir = Dir::pin(tmp.path()).unwrap();
        let cancel = AtomicBool::new(false);
        let mut requested = None;
        let mut bytes = 0;
        let result = observe(&dir, &cancel, &SyncRoots::default(), Inspection::Evidence, &mut |_, _, n| {
            if n > 0 {
                bytes += n;
                requested = Some(std::time::Instant::now());
                cancel.store(true, Ordering::Release);
            }
        });
        let latency = requested.unwrap().elapsed();
        assert_eq!(bytes, 65536);
        assert!(result.err().unwrap().contains("cancelado"));
        eprintln!("Cancelación tras el primer bloque: {latency:?}");
    }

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

#[cfg(test)]
mod performance_sample {
    use super::*;
    #[test]
    #[ignore = "medición sintética reproducible"]
    fn bench_inventory_sample() {
        let tmp = tempfile::tempdir().unwrap();
        let day = tmp.path().join("Jornada");
        let job = day.join("Encargo");
        let deep = job.join("Arte").join("Entrega");
        fs::create_dir_all(&deep).unwrap();
        fs::write(job.join("Grande.bin"), vec![17; 16 * 1024 * 1024]).unwrap();
        for i in 0..100 {
            fs::write(deep.join(format!("Pieza{i}.bin")), [37; 1024]).unwrap();
        }
        let cancel = AtomicBool::new(false);
        let roots = SyncRoots::default();
        for partial in [false, true] {
            if partial { fs::write(job.join(".sync"), []).unwrap(); }
            for _ in 0..3 {
                let start = std::time::Instant::now();
                let measured = measure(&Dir::pin(tmp.path()).unwrap(), &cancel, &roots).unwrap();
                let metadata = start.elapsed();
                let mode = if measured.skipped > 0 { Inspection::ScreenThenEvidence } else { Inspection::Evidence };
                let mut read = 0;
                let evidence = observe(&Dir::pin(&job).unwrap(), &cancel, &roots, mode, &mut |_, _, n| read += n).unwrap();
                assert_eq!(read, if partial { 0 } else { 2 * measured.bytes as usize });
                eprintln!("partial={partial} files={} bytes={} metadata_ms={} evidence_ms={}", measured.files, measured.bytes, metadata.as_millis(), (start.elapsed()-metadata).as_millis());
                assert_eq!(measured.bytes, 16 * 1024 * 1024 + 100 * 1024);
                assert_eq!(evidence.digest.is_none(), partial);
            }
        }
    }
}

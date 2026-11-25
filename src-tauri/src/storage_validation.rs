//! Native fixtures live in a newly created directory. No input path or Shell transfer.
use crate::{
    fsops::{Dir, Result},
    storage_scan::{self, SyncRoots},
};
use std::{
    fs, io,
    os::windows::{
        ffi::OsStrExt,
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    },
    path::Path,
    sync::atomic::AtomicBool,
};
use windows_sys::Win32::System::IO::DeviceIoControl;

// Set an NTFS mount-point buffer on an empty fixture directory opened without following links.
pub(crate) fn fixture_junction(link: &Path, target: &Path) -> io::Result<()> {
    let target = fs::canonicalize(target)?;
    let local = target
        .to_str()
        .and_then(|p| p.strip_prefix(r"\\?\"))
        .filter(|p| p.as_bytes().get(1) == Some(&b':'))
        .ok_or_else(|| io::Error::other("Se requiere un volumen local."))?;
    let substitute: Vec<u16> = format!(r"\??\{local}").encode_utf16().collect();
    let display: Vec<u16> = Path::new(local).as_os_str().encode_wide().collect();
    let a = u16::try_from(substitute.len() * 2).map_err(io::Error::other)?;
    let b = u16::try_from(display.len() * 2).map_err(io::Error::other)?;
    let len = usize::from(a) + usize::from(b) + 12;
    if len + 8 > 16384 {
        return Err(io::Error::other("Ruta demasiado larga."));
    }
    let mut buffer = Vec::new();
    buffer.extend(0xa0000003u32.to_le_bytes()); // IO_REPARSE_TAG_MOUNT_POINT
    for n in [len as u16, 0, 0, a, a + 2, b] {
        buffer.extend(n.to_le_bytes())
    }
    for c in substitute.into_iter().chain([0]).chain(display).chain([0]) {
        buffer.extend(c.to_le_bytes())
    }
    fs::create_dir(link)?;
    let file = fs::OpenOptions::new()
        .write(true)
        .custom_flags(0x02200000)
        .open(link)?;
    let mut returned = 0;
    // FSCTL_SET_REPARSE_POINT; the input buffer and owned handle outlive the call.
    if unsafe {
        DeviceIoControl(
            file.as_raw_handle(),
            0x000900a4,
            buffer.as_ptr().cast(),
            buffer.len() as u32,
            std::ptr::null_mut(),
            0,
            &mut returned,
            std::ptr::null_mut(),
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

fn probe(
    base: &Path,
    case: &str,
    make: fn(&Path, &Path) -> io::Result<()>,
    file: bool,
) -> Result<String> {
    let ordinary = base.join(case);
    fs::create_dir(&ordinary).map_err(|e| e.to_string())?;
    let protected = base.join("Protegido");
    let witness = protected.join("testigo.txt");
    let link = ordinary.join("Referencia");
    // Simulate a change between inventory and confirmation using only this generated tree.
    if file {
        fs::write(&link, b"original").map_err(|e| e.to_string())?
    } else {
        fs::create_dir(&link).map_err(|e| e.to_string())?;
        fs::write(link.join("original.txt"), b"original").map_err(|e| e.to_string())?
    }
    if measured(&ordinary)?.digest.is_none() {
        return Err("La muestra previa carece de huella.".into());
    }
    fs::rename(&link, base.join(format!("Original {case}"))).map_err(|e| e.to_string())?;
    if let Err(e) = make(&link, if file { &witness } else { &protected }) {
        let code = e.raw_os_error();
        let status = if matches!(code, Some(5 | 1314 | 50 | 1)) {
            "BLOQUEADA"
        } else {
            "FALLIDA"
        };
        return Ok(format!(
            "{status} · {case} · creación del enlace · {e}. Comportamiento sin probar."
        ));
    }
    let special = fs::symlink_metadata(&link)
        .map_err(|e| e.to_string())?
        .file_attributes()
        & 0x400
        != 0;
    let roots = SyncRoots::default(); // Isolate link behavior; actual provider lookup is a separate case.
    let m = storage_scan::evidence(&Dir::pin(&ordinary)?, &AtomicBool::new(false), &roots)?;
    if !special
        || m.skipped != 1
        || m.files != 0
        || m.bytes != 0
        || m.digest.is_some()
        || storage_scan::safe_ancestors(&link, &roots).is_ok()
        || fs::read(&witness).map_err(|e| e.to_string())? != b"testigo protegido"
    {
        return Err("Un enlace nativo creado no superó el control de aislamiento.".into());
    }
    Ok(format!("APROBADA · {case} · enlace nativo creado, destino omitido, huella bloqueada y testigo íntegro."))
}

fn junction(link: &Path, target: &Path) -> io::Result<()> {
    fixture_junction(link, target)
}
fn directory_link(link: &Path, target: &Path) -> io::Result<()> {
    std::os::windows::fs::symlink_dir(target, link)
}
fn file_link(link: &Path, target: &Path) -> io::Result<()> {
    std::os::windows::fs::symlink_file(target, link)
}

pub(crate) fn report() -> Result<(std::path::PathBuf, String)> {
    let lab = tempfile::Builder::new()
        .prefix("CW-Enlaces-")
        .tempdir()
        .map_err(|e| e.to_string())?
        .keep();
    let _pin = Dir::pin_app_data(&lab)?;
    let protected = lab.join("Protegido");
    fs::create_dir(&protected).map_err(|e| e.to_string())?;
    fs::write(protected.join("testigo.txt"), b"testigo protegido").map_err(|e| e.to_string())?;
    let mut lines = vec![format!(
        "Creative Workspace {} · {}",
        env!("CARGO_PKG_VERSION"),
        chrono::Utc::now()
    )];
    type LinkCase = (&'static str, fn(&Path, &Path) -> io::Result<()>, bool);
    let cases: [LinkCase; 3] = [
        ("Junction", junction, false),
        ("Symlink de directorio", directory_link, false),
        ("Symlink de archivo", file_link, true),
    ];
    for (name, make, file) in cases {
        lines.push(
            probe(&lab, name, make, file).unwrap_or_else(|e| format!("FALLIDA · {name} · {e}")),
        );
    }
    lines.push(
        match SyncRoots::read().and_then(|roots| storage_scan::safe_ancestors(&lab, &roots)) {
            Ok(()) => "APROBADA · Consulta del catálogo y antecesores del temporal.".into(),
            Err(e) => format!("BLOQUEADA · Consulta de sincronización · {e}"),
        },
    );
    for (name, run) in [
        ("Bloqueo de archivo", locked_file as fn(&Path) -> Result<()>),
        ("Cambio con mismo tamaño y fecha", unchanged_metadata),
        ("Protección del directorio superior", parent_stability),
        ("Ubicación con marcador de sincronización", marked_location),
    ] {
        let outcome = match run(&lab) {
            Ok(()) => format!("APROBADA · {name}"),
            Err(e) => format!("FALLIDA · {name} · {e}"),
        };
        lines.push(outcome);
    }
    lines.push("NO EJECUTADA · Sustitución durante RecycleItem e interrupción dentro del Shell. El diagnóstico de enlaces no ejecuta traslados.".into());
    let body = lines.join("\r\n");
    let output = lab.join("seguridad.txt");
    fs::write(&output, &body).map_err(|e| e.to_string())?;
    Ok((output, body))
}

fn measured(dir: &Path) -> Result<storage_scan::Measure> {
    storage_scan::evidence(
        &Dir::pin(dir)?,
        &AtomicBool::new(false),
        &SyncRoots::default(),
    )
}
fn locked_file(base: &Path) -> Result<()> {
    let dir = base.join("Bloqueado");
    fs::create_dir(&dir).map_err(|e| e.to_string())?;
    let _locked = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .share_mode(0)
        .open(dir.join("ocupado"))
        .map_err(|e| e.to_string())?;
    let m = measured(&dir)?;
    if m.skipped != 1 || m.digest.is_some() {
        return Err("El archivo ocupado recibió una huella.".into());
    }
    Ok(())
}
fn unchanged_metadata(base: &Path) -> Result<()> {
    let dir = base.join("Huella");
    fs::create_dir(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("muestra");
    fs::write(&path, b"uno").map_err(|e| e.to_string())?;
    let before = measured(&dir)?.digest.ok_or("Falta la huella inicial.")?;
    let time = fs::metadata(&path)
        .and_then(|m| m.modified())
        .map_err(|e| e.to_string())?;
    fs::write(&path, b"dos").map_err(|e| e.to_string())?;
    fs::OpenOptions::new()
        .write(true)
        .open(&path)
        .and_then(|f| f.set_modified(time))
        .map_err(|e| e.to_string())?;
    if measured(&dir)?.digest.ok_or("Falta la segunda huella.")? == before {
        return Err("Cambio de bytes sin detectar.".into());
    }
    Ok(())
}
fn parent_stability(base: &Path) -> Result<()> {
    let dir = base.join("Contenedor");
    fs::create_dir(&dir).map_err(|e| e.to_string())?;
    let mut pinned = Dir::pin(&dir)?;
    pinned.allow_child_rename()?;
    let moved = base.join("Contenedor alterno");
    // Check the native parent share mode from a separate thread while the guard is alive.
    let result = std::thread::scope(|scope| scope.spawn(|| fs::rename(&dir, &moved)).join())
        .map_err(|_| "Error del hilo de prueba.")?;
    if !matches!(result, Err(ref e) if matches!(e.raw_os_error(),Some(5|32)))
        || !dir.is_dir()
        || moved.exists()
    {
        return Err("No se confirmó el bloqueo del contenedor.".into());
    }
    Ok(())
}
fn marked_location(base: &Path) -> Result<()> {
    let dir = base.join("Marcador");
    fs::create_dir(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join(".stfolder"), b"marcador ficticio").map_err(|e| e.to_string())?;
    if storage_scan::check_markers(&dir).is_ok() || measured(&dir)?.digest.is_some() {
        return Err("Marcador sin detectar.".into());
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validator_reports_fixture_capabilities_individually() {
        let (path, report) = report().unwrap();
        assert_eq!(fs::read_to_string(path).unwrap(), report);
        println!("{report}");
        assert!(
            !report.lines().any(|line| line.starts_with("FALLIDA")),
            "{report}"
        );
        assert_eq!(
            report
                .lines()
                .filter(|line| line.contains("enlace nativo creado")
                    || line.contains("creación del enlace"))
                .count(),
            3
        );
        assert!(report.contains("APROBADA · Cambio con mismo tamaño y fecha"));
    }
}

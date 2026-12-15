use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::{
    fs, io,
    path::{Component, Path, PathBuf},
};

pub type Result<T> = std::result::Result<T, String>;
const REPARSE: u32 = 0x400;
const BACKUP_SEMANTICS: u32 = 0x02000000;
const OPEN_REPARSE_POINT: u32 = 0x00200000;

pub fn input_name(value: &str) -> Result<&str> {
    // Normalize pasted outer spaces only at the point of user input.
    name(value.trim_matches(|c: char| c.is_whitespace() && !c.is_control()))
}
pub fn name(value: &str) -> Result<&str> {
    if value.encode_utf16().count() > 72 {
        return Err("Máximo 72 unidades UTF-16 para la carpeta.".into());
    }
    component(value)
}
pub(crate) fn component(value: &str) -> Result<&str> {
    if value.trim() != value || value.ends_with('.') {
        return Err("Quita espacios exteriores o el punto final del nombre.".into());
    }
    if let Some(ch) = value.chars().find(|c| c.is_control() || *c == '~') {
        return Err(format!("Quita el carácter {ch:?} del nombre de carpeta."));
    }
    windows_component(value)
}
pub(super) fn windows_component(value: &str) -> Result<&str> {
    let stem = value
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    let serial = stem
        .strip_prefix("COM")
        .or_else(|| stem.strip_prefix("LPT"));
    let device = ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&stem.as_str())
        || serial.is_some_and(|n| {
            [
                "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "¹", "²", "³",
            ]
            .contains(&n)
        });
    if value.is_empty() {
        return Err("Escribe un nombre de carpeta.".into());
    }
    if value.encode_utf16().count() > 255 {
        return Err("Acorta el nombre de la carpeta.".into());
    }
    if device {
        return Err("Windows reserva ese nombre para un dispositivo. Elige otro.".into());
    }
    if let Some(ch) = value
        .chars()
        .find(|c| *c < ' ' || r#"<>:"/\|?*"#.contains(*c))
    {
        return Err(format!("Quita el carácter {ch:?} del nombre de carpeta."));
    }
    Ok(value)
}
// Roots retain the v1 ASCII identity rules because clients.root uses SQLite NOCASE.
pub fn root_name(value: &str) -> Result<&str> {
    name(value)?;
    if !value
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || " _-".contains(c))
    {
        return Err(
            "La raíz de laboratorio admite letras A-Z, números, espacios y guiones.".into(),
        );
    }
    Ok(value)
}

// Pin every accepted directory from the private arena down while operating.
// OPEN_REPARSE_POINT inspects the link itself; deny write/delete sharing.
pub struct Dir {
    pub path: PathBuf,
    _handle: fs::File,
}
impl Dir {
    pub(crate) fn handle(&self) -> &fs::File {
        &self._handle
    }
    pub fn pin(path: &Path) -> Result<Self> {
        Self::open(path, 1).map_err(|e| e.to_string())
    }
    // SQLite activates its snapshot by renaming a child in this directory.
    // Permit directory writes here while still denying delete sharing.
    pub fn pin_app_data(path: &Path) -> Result<Self> {
        Self::open(path, 1 | 2).map_err(|e| e.to_string())
    }
    // Re-pin a fixture's date container before a child rename. Both handles overlap:
    // the container itself never grants DELETE sharing.
    #[cfg(any(test, feature = "laboratory"))]
    pub(crate) fn allow_child_rename(&mut self) -> Result<()> {
        let replacement = Self::open(&self.path, 1 | 2).map_err(|e| e.to_string())?;
        if crate::storage_scan::identity(self.handle())
            .map_err(|e| e.to_string())?
            .0
            != crate::storage_scan::identity(replacement.handle())
                .map_err(|e| e.to_string())?
                .0
        {
            return Err("Cambió la identidad del contenedor.".into());
        }
        *self = replacement;
        Ok(())
    }
    pub(crate) fn open(path: &Path, sharing: u32) -> io::Result<Self> {
        let handle = fs::OpenOptions::new()
            .access_mode(0x81)
            .share_mode(sharing)
            .custom_flags(BACKUP_SEMANTICS | OPEN_REPARSE_POINT)
            .open(path)?;
        let meta = handle.metadata()?;
        if !meta.is_dir() || meta.file_attributes() & REPARSE != 0 {
            return Err(io::Error::other("Se esperaba una carpeta local ordinaria."));
        }
        Ok(Self {
            path: path.into(),
            _handle: handle,
        })
    }
    pub fn child(&self, part: &str, create: bool) -> Result<Self> {
        let path = self.path.join(component(part)?);
        if create {
            match fs::create_dir(&path) {
                Ok(()) => (),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => (),
                Err(e) => return Err(e.to_string()),
            }
        }
        Self::pin(&path)
    }
}

pub fn selected(arena: &Path, picked: &Path) -> Result<String> {
    let relative = picked
        .strip_prefix(arena)
        .map_err(|_| "Elige una carpeta dentro del laboratorio.")?;
    let mut parts = relative.components();
    match (parts.next(), parts.next()) {
        (Some(Component::Normal(part)), None) => {
            Ok(root_name(part.to_str().ok_or("Nombre inválido")?)?.into())
        }
        _ => Err("Elige una subcarpeta directa del laboratorio.".into()),
    }
}

#[derive(serde::Serialize, Default)]
pub struct Size {
    pub bytes: u64,
    pub files: u64,
    pub skipped: u64,
}

pub fn measure(dir: &Dir) -> Result<Size> {
    fn visit(dir: &Dir, depth: usize, total: &mut Size) -> Result<()> {
        for item in fs::read_dir(&dir.path).map_err(|e| e.to_string())? {
            let entry = match item {
                Ok(v) => v,
                Err(_) => {
                    total.skipped += 1;
                    continue;
                }
            };
            let path = entry.path();
            let meta = match fs::symlink_metadata(&path) {
                Ok(v) => v,
                Err(_) => {
                    total.skipped += 1;
                    continue;
                }
            };
            if meta.file_attributes() & REPARSE != 0 {
                total.skipped += 1;
            } else if meta.is_dir() {
                if depth >= 64
                    || Dir::pin(&path)
                        .and_then(|d| visit(&d, depth + 1, total))
                        .is_err()
                {
                    total.skipped += 1;
                }
            } else if meta.is_file() {
                total.bytes += meta.len();
                total.files += 1;
            }
        }
        Ok(())
    }
    let mut total = Size::default();
    visit(dir, 0, &mut total)?;
    Ok(total)
}

#[cfg(test)]
pub fn availability(arena: &Path, parts: &[&str]) -> &'static str {
    availability_from(Dir::open(arena, 1).map(|dir| vec![dir]), parts)
}

#[cfg(test)]
fn availability_from(initial: io::Result<Vec<Dir>>, parts: &[&str]) -> &'static str {
    let probe = || -> io::Result<()> {
        let mut pins = initial?;
        for part in parts {
            let part = component(part).map_err(io::Error::other)?;
            let path = pins.last().unwrap().path.join(part);
            pins.push(Dir::open(&path, 1)?);
        }
        Ok(())
    };
    match probe() {
        Ok(()) => "available",
        Err(e) if e.kind() == io::ErrorKind::NotFound => "missing",
        Err(_) => "unknown",
    }
}

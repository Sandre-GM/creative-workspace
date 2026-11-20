use std::{fs, io, path::{Component, Path, PathBuf}};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};

pub type Result<T> = std::result::Result<T, String>;
const REPARSE: u32 = 0x400;
const BACKUP_SEMANTICS: u32 = 0x02000000;
const OPEN_REPARSE_POINT: u32 = 0x00200000;

// ASCII deliberately avoids NTFS Unicode casing/normalization surprises in the PoC.
// Reject literal 8.3 aliases as well as DOS devices and shell punctuation.
pub fn name(value: &str) -> Result<&str> {
    let allowed = |c: char| c.is_ascii_alphanumeric() || " _-".contains(c);
    let upper = value.to_ascii_uppercase();
    let device = ["CON","PRN","AUX","NUL"].contains(&upper.as_str())
        || (upper.len() == 4 && (upper.starts_with("COM") || upper.starts_with("LPT"))
            && upper.as_bytes()[3].is_ascii_digit());
    if value.is_empty() || value.len() > 72 || value.trim() != value
        || !value.chars().all(allowed) || device {
        return Err("Usa de 1 a 72 letras A-Z, números, espacios interiores, guiones o guion bajo. Evita nombres reservados.".into());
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
    pub fn pin(path: &Path) -> Result<Self> {
        let handle = fs::OpenOptions::new().access_mode(0x81).share_mode(1)
            .custom_flags(BACKUP_SEMANTICS | OPEN_REPARSE_POINT)
            .open(path).map_err(|e| e.to_string())?;
        let meta = handle.metadata().map_err(|e| e.to_string())?;
        if !meta.is_dir() || meta.file_attributes() & REPARSE != 0 {
            return Err("Se esperaba una carpeta local ordinaria.".into());
        }
        Ok(Self { path: path.into(), _handle: handle })
    }
    pub fn child(&self, part: &str, create: bool) -> Result<Self> {
        let path = self.path.join(name(part)?);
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
    let relative = picked.strip_prefix(arena).map_err(|_| "Elige una carpeta dentro del laboratorio.")?;
    let mut parts = relative.components();
    match (parts.next(), parts.next()) {
        (Some(Component::Normal(part)), None) => Ok(name(part.to_str().ok_or("Nombre inválido")?)?.into()),
        _ => Err("Elige una subcarpeta directa del laboratorio.".into()),
    }
}

#[derive(serde::Serialize, Default)]
pub struct Size { pub bytes: u64, pub files: u64, pub skipped: u64 }

pub fn measure(dir: &Dir) -> Result<Size> {
    fn visit(dir: &Dir, depth: usize, total: &mut Size) -> Result<()> {
        for item in fs::read_dir(&dir.path).map_err(|e| e.to_string())? {
            let entry = match item { Ok(v) => v, Err(_) => { total.skipped += 1; continue } };
            let path = entry.path();
            let meta = match fs::symlink_metadata(&path) {
                Ok(v) => v, Err(_) => { total.skipped += 1; continue }
            };
            if meta.file_attributes() & REPARSE != 0 { total.skipped += 1; }
            else if meta.is_dir() {
                if depth >= 64 || Dir::pin(&path).and_then(|d| visit(&d, depth+1, total)).is_err() {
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

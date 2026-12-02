use crate::{
    fsops::{self, Dir, Result},
    storage_scan::{self, SyncRoots},
    store, Lab,
};
use rusqlite::TransactionBehavior;
use std::{
    fs, io,
    os::windows::ffi::OsStrExt,
    path::{Component, Path, PathBuf, Prefix},
    sync::Mutex,
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Environment {
    Laboratory,
    Operational,
}

pub(crate) type PendingRoot = Mutex<Option<SelectedRoot>>;

pub(crate) struct SelectedRoot {
    path: String,
    identity: (u32, u64),
}

fn work_path(input: &str) -> Result<&Path> {
    let path = Path::new(input);
    let mut components = path.components();
    if !matches!(components.next(), Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_)))
        || components.next() != Some(Component::RootDir)
        || path.parent().is_none()
    {
        return Err("Selecciona una carpeta en un disco local fijo.".into());
    }
    for part in components {
        let Component::Normal(name) = part else {
            return Err("La ruta seleccionada no es válida.".into());
        };
        fsops::component(name.to_str().ok_or("Ruta no representable.")?)?;
    }
    Ok(path)
}

fn pin_operational(input: &str) -> io::Result<Vec<Dir>> {
    let path = work_path(input).map_err(io::Error::other)?;
    let ancestors: Vec<_> = path
        .ancestors()
        .take_while(|part| part.has_root())
        .collect();
    let volume = ancestors
        .last()
        .ok_or(io::Error::other("Falta el disco local."))?;
    let wide: Vec<_> = volume.as_os_str().encode_wide().chain(Some(0)).collect();
    // GetDriveTypeW reads a NUL-terminated path. DRIVE_FIXED is 3.
    if unsafe { windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(wide.as_ptr()) } != 3 {
        return Err(io::Error::other(
            "Selecciona una carpeta en un disco local fijo.",
        ));
    }
    let mut held = Vec::new();
    // An actual volume root has no parent entry. Every directory below it
    // is inspected without following reparse points and held without write/delete sharing.
    for directory in ancestors.into_iter().rev().skip(1) {
        held.push(Dir::open(directory, 1)?);
    }
    let root = held
        .last()
        .ok_or(io::Error::other("Selecciona una subcarpeta del disco."))?;
    storage_scan::confirm_location(root.handle(), path).map_err(io::Error::other)?;
    Ok(held)
}

fn identities(held: &[Dir]) -> Result<Vec<(u32, u64)>> {
    held.iter()
        .map(|dir| {
            storage_scan::identity(dir.handle())
                .map(|(id, _)| id)
                .map_err(|e| e.to_string())
        })
        .collect()
}

fn overlap(a: &Path, b: &Path) -> bool {
    let a = PathBuf::from(a.as_os_str().to_string_lossy().to_uppercase());
    let b = PathBuf::from(b.as_os_str().to_string_lossy().to_uppercase());
    a.starts_with(&b) || b.starts_with(&a)
}

fn empty_local_root(lab: &Lab, path: &str) -> Result<Vec<Dir>> {
    let held = lab.client_pins(path)?;
    let root = held.last().ok_or("Falta la carpeta del cliente.")?;
    storage_scan::safe_ancestors(&root.path, &SyncRoots::read()?)?;
    for dir in &held {
        storage_scan::check_markers(&dir.path)?;
    }
    if fs::read_dir(&root.path)
        .map_err(|e| e.to_string())?
        .next()
        .is_some()
    {
        return Err("Selecciona una carpeta vacía para este espacio.".into());
    }
    Ok(held)
}

impl Lab {
    pub(crate) fn client_path(&self, input: &str) -> Result<PathBuf> {
        match self.environment {
            Environment::Laboratory => Ok(self.arena.join(fsops::root_name(input)?)),
            Environment::Operational => {
                let path = work_path(input)?;
                if overlap(path, &self.arena) {
                    return Err(
                        "Elige una carpeta fuera de los datos de Creative Workspace.".into(),
                    );
                }
                Ok(path.into())
            }
        }
    }

    fn pin_client(&self, input: &str) -> io::Result<Vec<Dir>> {
        match self.environment {
            Environment::Laboratory => {
                let path = self.client_path(input).map_err(io::Error::other)?;
                let arena = Dir::open(&self.arena, 1)?;
                let client = Dir::open(&path, 1)?;
                Ok(vec![arena, client])
            }
            Environment::Operational => {
                self.client_path(input).map_err(io::Error::other)?;
                pin_operational(input)
            }
        }
    }

    pub(crate) fn client_pins(&self, input: &str) -> Result<Vec<Dir>> {
        self.pin_client(input).map_err(|e| e.to_string())
    }

    pub(crate) fn client_availability(&self, input: &str, relative: &[&str]) -> &'static str {
        fsops::availability_from(self.pin_client(input), relative)
    }
}

impl SelectedRoot {
    pub(crate) fn from_picker(lab: &Lab, path: &Path) -> Result<Self> {
        let value = path.to_str().ok_or("Ruta no representable.")?;
        let held = empty_local_root(lab, value)?;
        let identity = *identities(&held)?
            .last()
            .ok_or("Falta la carpeta seleccionada.")?;
        Ok(Self {
            path: value.into(),
            identity,
        })
    }

    pub(crate) fn path(&self) -> &str {
        &self.path
    }

    pub(crate) fn register(&self, lab: &Lab, name: &str, submitted: &str) -> Result<i64> {
        if submitted != self.path {
            return Err("Selecciona esta carpeta con el diálogo de Windows.".into());
        }
        let held = empty_local_root(lab, &self.path)?;
        let current = identities(&held)?;
        if current.last() != Some(&self.identity) {
            return Err("Cambió la carpeta seleccionada. Vuelve a elegirla.".into());
        }
        let mut db = store::connect(&lab.db)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(store::err)?;
        let mut guarded_clients = Vec::new();
        for client in store::clients(&tx)? {
            let existing = lab.client_path(&client.root)?;
            if overlap(&existing, Path::new(&self.path)) {
                return Err("La carpeta coincide o se superpone con otro espacio.".into());
            }
            if let Ok(registered) = lab.pin_client(&client.root) {
                let previous = identities(&registered)?;
                if previous.contains(&self.identity)
                    || previous.last().is_some_and(|id| current.contains(id))
                {
                    return Err("La carpeta coincide o se superpone con otro espacio.".into());
                }
                guarded_clients.push(registered);
            }
        }
        let id = store::add_client(&tx, name, &self.path)?;
        tx.commit().map_err(store::err)?;
        Ok(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace(base: &Path) -> Lab {
        let arena = base.join("Datos");
        fs::create_dir(&arena).unwrap();
        let db = arena.join("operativo.sqlite3");
        store::init(&db).unwrap();
        Lab {
            environment: Environment::Operational,
            arena,
            db,
            scan: Mutex::new(()),
        }
    }

    #[test]
    fn selection_cannot_authorize_a_different_or_replaced_folder() {
        let temp = tempfile::tempdir().unwrap();
        let lab = workspace(temp.path());
        let path = temp.path().join("Edición ficticia");
        let other = temp.path().join("Espacio distinto");
        fs::create_dir(&path).unwrap();
        fs::create_dir(&other).unwrap();
        let approved = SelectedRoot::from_picker(&lab, &path).unwrap();
        assert!(approved
            .register(&lab, "Taller ficticio", other.to_str().unwrap())
            .is_err());
        fs::rename(&path, temp.path().join("Original desplazado")).unwrap();
        fs::create_dir(&path).unwrap();
        assert!(approved
            .register(&lab, "Taller ficticio", approved.path())
            .unwrap_err()
            .contains("Cambió la carpeta"));
        assert!(store::clients(&store::connect(&lab.db).unwrap())
            .unwrap()
            .is_empty());
    }

    #[test]
    fn independent_workspaces_cannot_share_or_nest_roots() {
        let temp = tempfile::tempdir().unwrap();
        let lab = workspace(temp.path());
        let path = temp.path().join("Ilustración");
        let other = temp.path().join("Ilustración copia");
        fs::create_dir(&path).unwrap();
        fs::create_dir(&other).unwrap();
        let approved = SelectedRoot::from_picker(&lab, &path).unwrap();
        let client = approved
            .register(&lab, "Taller A", approved.path())
            .unwrap();
        assert!(approved
            .register(&lab, "Duplicado", approved.path())
            .is_err());
        let nested = path.join("Subcarpeta");
        fs::create_dir(&nested).unwrap();
        let overlap = SelectedRoot::from_picker(&lab, &nested).unwrap();
        assert!(overlap
            .register(&lab, "Taller anidado", overlap.path())
            .is_err());
        let other = SelectedRoot::from_picker(&lab, &other).unwrap();
        other.register(&lab, "Taller B", other.path()).unwrap();
        let db = store::connect(&lab.db).unwrap();
        let job = store::insert_job(&db, client, "12-01-26", "Lámina", true).unwrap();
        lab.provision(job).unwrap();
        assert!(lab
            .folders(job)
            .unwrap()
            .last()
            .unwrap()
            .path
            .starts_with(path));
    }

    #[test]
    fn junction_in_ancestor_chain_and_application_data_are_rejected() {
        let temp = tempfile::tempdir().unwrap();
        let lab = workspace(temp.path());
        let outside = temp.path().join("Destino ficticio");
        let junction = temp.path().join("Enlace ficticio");
        fs::create_dir(&outside).unwrap();
        fs::create_dir(outside.join("Carpeta")).unwrap();
        crate::storage_validation::fixture_junction(&junction, &outside).unwrap();
        assert!(SelectedRoot::from_picker(&lab, &junction.join("Carpeta")).is_err());
        let inside = lab.arena.join("Carpeta");
        fs::create_dir(&inside).unwrap();
        assert!(SelectedRoot::from_picker(&lab, &inside).is_err());
        assert!(SelectedRoot::from_picker(&lab, temp.path()).is_err());
    }
}

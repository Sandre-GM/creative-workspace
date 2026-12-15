use crate::fsops::Result;
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};

const SCANNING: &str = "El análisis de almacenamiento está en curso. Espera a que finalice o cancélalo para realizar esta acción.";

#[derive(Default)]
pub(crate) struct ScanAccess(Arc<Mutex<Access>>);

#[derive(Default)]
struct Access {
    scan: Option<Active>,
    mutations: HashMap<i64, Mutations>,
}

struct Active {
    client: i64,
    operation: String,
    cancel: Arc<AtomicBool>,
}

#[derive(Default)]
struct Mutations {
    count: usize,
    storage: bool,
    cleanup: Option<Active>,
}

pub(crate) struct ScanLease {
    access: Arc<Mutex<Access>>,
    pub(crate) cancel: Arc<AtomicBool>,
}

pub(crate) struct MutationLease {
    access: Arc<Mutex<Access>>,
    client: i64,
    storage: bool,
}

impl ScanAccess {
    pub(crate) fn start(&self, client: i64, operation: String) -> Result<ScanLease> {
        let mut access = self.0.lock().map_err(|e| e.to_string())?;
        if access.scan.is_some() {
            return Err("Hay otro análisis de almacenamiento en curso.".into());
        }
        if access.mutations.contains_key(&client) {
            return Err("Hay una operación en curso en este espacio. Espera a que finalice antes de analizar.".into());
        }
        let cancel = Arc::new(AtomicBool::new(false));
        access.scan = Some(Active { client, operation, cancel: cancel.clone() });
        Ok(ScanLease { access: self.0.clone(), cancel })
    }

    pub(crate) fn cancel(&self, client: i64, operation: &str) -> Result<()> {
        let access = self.0.lock().map_err(|e| e.to_string())?;
        if let Some(scan) = access.scan.as_ref().filter(|scan| scan.client == client && scan.operation == operation) {
            scan.cancel.store(true, Ordering::Release);
        }
        Ok(())
    }

    pub(crate) fn write(&self, client: i64) -> Result<MutationLease> {
        self.mutation(client, false, None)
    }

    pub(crate) fn storage(&self, client: i64) -> Result<MutationLease> {
        self.mutation(client, true, None)
    }

    pub(crate) fn start_cleanup(&self, client: i64, operation: String) -> Result<(MutationLease, Arc<AtomicBool>)> {
        if operation.len() != 36 || !operation.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit()) {
            return Err("Identificador de limpieza inválido.".into());
        }
        let cancel = Arc::new(AtomicBool::new(false));
        let cleanup = Active { client, operation, cancel: cancel.clone() };
        Ok((self.mutation(client, true, Some(cleanup))?, cancel))
    }

    pub(crate) fn cancel_cleanup(&self, client: i64, operation: &str) -> Result<()> {
        let access = self.0.lock().map_err(|e| e.to_string())?;
        if let Some(active) = access.mutations.get(&client).and_then(|m| m.cleanup.as_ref())
            .filter(|active| active.operation == operation) {
            active.cancel.store(true, Ordering::Release);
        }
        Ok(())
    }

    fn mutation(&self, client: i64, storage: bool, cleanup: Option<Active>) -> Result<MutationLease> {
        let mut access = self.0.lock().map_err(|e| e.to_string())?;
        if access.scan.as_ref().is_some_and(|scan| scan.client == client) {
            return Err(SCANNING.into());
        }
        let mutations = access.mutations.entry(client).or_default();
        if storage && mutations.storage {
            return Err("Hay otra operación en curso.".into());
        }
        mutations.count += 1;
        mutations.storage |= storage;
        if storage {
            mutations.cleanup = cleanup;
        }
        Ok(MutationLease { access: self.0.clone(), client, storage })
    }
}

impl Drop for ScanLease {
    fn drop(&mut self) {
        self.access.lock().unwrap_or_else(|e| e.into_inner()).scan = None;
    }
}

impl Drop for MutationLease {
    fn drop(&mut self) {
        let mut access = self.access.lock().unwrap_or_else(|e| e.into_inner());
        let mutations = access.mutations.get_mut(&self.client).expect("active mutation lease");
        mutations.count -= 1;
        if self.storage {
            mutations.storage = false;
            mutations.cleanup = None;
        }
        if mutations.count == 0 {
            access.mutations.remove(&self.client);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Barrier;

    #[test]
    fn excludes_same_client_in_both_directions_and_allows_independent_writes() {
        let access = ScanAccess::default();
        let started = Barrier::new(2);
        let checked = Barrier::new(2);
        std::thread::scope(|scope| {
            scope.spawn(|| {
                let _write = access.write(1).unwrap();
                started.wait();
                checked.wait();
            });
            started.wait();
            assert!(access.start(1, "anterior".into()).is_err());
            checked.wait();
        });
        let scan = access.start(1, "primero".into()).unwrap();
        std::thread::scope(|scope| {
            scope.spawn(|| {
                assert!(access.write(1).err().unwrap().contains("análisis de almacenamiento"));
                assert!(access.storage(1).is_err());
                assert!(access.start(2, "duplicado".into()).is_err());
                let _other = access.storage(2).unwrap();
                assert!(access.storage(2).is_err());
                assert!(access.write(2).is_ok());
            });
        });
        access.cancel(2, "primero").unwrap();
        assert!(!scan.cancel.load(Ordering::Acquire));
        access.cancel(1, "primero").unwrap();
        assert!(scan.cancel.load(Ordering::Acquire));
        assert!(access.write(1).is_err());
        drop(scan);
        let next = access.start(1, "segundo".into()).unwrap();
        access.cancel(1, "primero").unwrap();
        assert!(!next.cancel.load(Ordering::Acquire));
        drop(next);
        assert!(access.write(1).is_ok());
    }
}

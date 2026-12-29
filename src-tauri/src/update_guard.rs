use tauri::ipc::{CommandArg, CommandItem, InvokeError};

pub(crate) struct Work {
    #[cfg(feature = "updater-core")]
    _lease: Lease,
}

#[cfg(all(test, not(feature = "updater-core")))]
impl Work {
    pub(crate) fn test() -> Self {
        Self {}
    }
}

impl<'de, R: tauri::Runtime> CommandArg<'de, R> for Work {
    fn from_command(_command: CommandItem<'de, R>) -> Result<Self, InvokeError> {
        #[cfg(feature = "updater-core")]
        {
            let gate = tauri::State::<Gate>::from_command(_command)?;
            Ok(Self {
                _lease: gate.work()?,
            })
        }
        #[cfg(not(feature = "updater-core"))]
        Ok(Self {})
    }
}

#[cfg(any(test, feature = "updater-core"))]
use std::sync::{Arc, Mutex};

#[cfg(any(test, feature = "updater-core"))]
#[derive(Default)]
pub(crate) struct Gate(Arc<Mutex<Access>>);

#[cfg(any(test, feature = "updater-core"))]
#[derive(Default)]
struct Access {
    work: usize,
    reserved: bool,
    sessions: std::collections::HashMap<i64, u64>,
    next: u64,
}

#[cfg(any(test, feature = "updater-core"))]
pub(crate) struct Lease(Arc<Mutex<Access>>, bool);

#[cfg(any(test, feature = "updater-core"))]
impl Gate {
    pub(crate) fn work(&self) -> Result<Lease, String> {
        let mut state = self.0.lock().map_err(|e| e.to_string())?;
        if state.reserved {
            return Err(
                "Hay una instalación en preparación. Cancélala o complétala en Configuración."
                    .into(),
            );
        }
        state.work += 1;
        Ok(Lease(self.0.clone(), false))
    }

    pub(crate) fn reserve(&self) -> Result<Lease, String> {
        let mut state = self.0.lock().map_err(|e| e.to_string())?;
        if !state.sessions.is_empty() {
            return Err(
                "Finaliza o abandona las sesiones de revisión de limpieza abiertas.".into(),
            );
        }
        if state.work != 0 || state.reserved {
            return Err("Espera a que finalicen los análisis y demás operaciones en curso.".into());
        }
        state.reserved = true;
        Ok(Lease(self.0.clone(), true))
    }

    pub(crate) fn begin_review(&self, client: i64) -> Result<u64, String> {
        let _work = self.work()?;
        let mut state = self.0.lock().map_err(|e| e.to_string())?;
        if state.sessions.contains_key(&client) {
            return Err("Ya hay una sesión de limpieza en este espacio.".into());
        }
        state.next += 1;
        let id = state.next;
        state.sessions.insert(client, id);
        Ok(id)
    }

    pub(crate) fn finish_review(&self, client: i64, id: u64) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|e| e.to_string())?;
        if state.sessions.get(&client) != Some(&id) {
            return Err("La sesión de limpieza ya no coincide.".into());
        }
        state.sessions.remove(&client);
        Ok(())
    }

    #[cfg(feature = "updater-core")]
    pub(crate) fn require_review(&self, client: i64) -> Result<(), String> {
        self.0
            .lock()
            .map_err(|e| e.to_string())?
            .sessions
            .contains_key(&client)
            .then_some(())
            .ok_or_else(|| "Abre una sesión de revisión para continuar.".into())
    }
}

#[cfg(any(test, feature = "updater-core"))]
impl Drop for Lease {
    fn drop(&mut self) {
        let mut state = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if self.1 {
            state.reserved = false;
        } else {
            state.work -= 1;
        }
    }
}

#[cfg(test)]
#[test]
fn reservation_excludes_commands_and_pending_reviews_until_released() {
    let gate = Gate::default();
    let scan_or_write = gate.work().unwrap();
    assert!(gate.reserve().is_err());
    drop(scan_or_write);
    let review = gate.begin_review(1).unwrap();
    assert!(gate.finish_review(2, review).is_err());
    assert!(gate.reserve().is_err());
    gate.finish_review(1, review).unwrap();
    let install = gate.reserve().unwrap();
    assert!(gate.work().is_err());
    assert!(gate.begin_review(1).is_err());
    assert!(gate.reserve().is_err());
    drop(install);
    assert!(gate.work().is_ok());
}

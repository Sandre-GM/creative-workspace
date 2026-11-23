//! The only native transfer in the application accepts a freshly generated fixture.
use super::*;
use crate::delivery;
use rfd::{MessageButtons, MessageDialog, MessageDialogResult};
use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
use windows::{
    core::HSTRING,
    Win32::{
        System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::Shell::{
            BHID_Transfer, FOLDERID_RecycleBinFolder, IShellItem, ITransferSource,
            SHCreateItemFromParsingName, SHGetKnownFolderItem, KF_FLAG_DEFAULT, SICHINT_CANONICAL,
        },
    },
};
use windows_sys::Win32::Storage::CloudFilters::{
    CfGetSyncRootInfoByHandle, CF_SYNC_ROOT_INFO_BASIC,
};

#[tauri::command]
pub fn launch_lab() -> Result<()> {
    std::process::Command::new(std::env::current_exe().map_err(err)?)
        .arg("--validar-papelera")
        .spawn()
        .map(|_| ())
        .map_err(err)
}
fn prompt(title: &str, text: &str, buttons: MessageButtons) -> MessageDialogResult {
    MessageDialog::new()
        .set_title(title)
        .set_description(text)
        .set_buttons(buttons)
        .show()
}
fn location(handle: &fs::File) -> Result<()> {
    let mut data = [0u64; 32];
    let mut used = 0;
    let hr = unsafe {
        CfGetSyncRootInfoByHandle(
            handle.as_raw_handle(),
            CF_SYNC_ROOT_INFO_BASIC,
            data.as_mut_ptr().cast(),
            std::mem::size_of_val(&data) as u32,
            &mut used,
        )
    };
    match hr as u32 {
      0x80070186=>Ok(()), // ERROR_CLOUD_FILE_NOT_UNDER_SYNC_ROOT
      0x80070178=>Err("Ubicación desconocida. Windows indica que el objeto no es un archivo de nube, pero no confirmó su raíz.".into()),
      n if hr<0=>Err(format!("Error técnico al consultar la ubicación · CfGetSyncRootInfoByHandle · HRESULT 0x{n:08X}.")),
      _=>Err("Carpeta sincronizada confirmada por Windows.".into())
    }
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
const PIECE: &str = "prueba.txt";
const PENDING: &str = "Resultado pendiente de confirmar";
struct Fixture {
    lab: Lab,
    client: i64,
    job: i64,
    path: PathBuf,
    witness: PathBuf,
    payload: Vec<u8>,
    name: String,
}
impl Fixture {
    fn new(base: &Path) -> Result<Self> {
        let name = base
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("Nombre temporal no disponible.")?
            .to_string();
        let lab = Lab {
            arena: base.join("Laboratorio"),
            db: base.join("laboratorio.sqlite3"),
            scan: Mutex::new(()),
        };
        fs::create_dir(&lab.arena).map_err(err)?;
        fs::create_dir(lab.arena.join("Demo")).map_err(err)?;
        store::init(&lab.db)?;
        let db = store::connect(&lab.db)?;
        let client = store::add_client(&db, "Validación ficticia", "Demo")?;
        let day = chrono::Local::now().format("%m-%d-%y").to_string();
        let job = store::insert_job(&db, client, &day, &name, true)?;
        lab.provision(job)?;
        let path = lab.folders(job)?[3].path.clone();
        let sibling = store::insert_job(&db, client, &day, "Testigo", true)?;
        lab.provision(sibling)?;
        let witness = lab.folders(sibling)?[3].path.join("testigo.txt");
        let payload = format!("Creative Workspace · {name}").into_bytes();
        fs::write(path.join(PIECE), &payload).map_err(err)?;
        fs::write(&witness, &payload).map_err(err)?;
        store::update_state(&db, client, job, "production", "finished")?;
        store::update_state(&db, client, job, "retention", "review")?;
        db.execute("INSERT INTO deliveries(client_id,job_id,delivered_on,medium,notes,token,url) VALUES (?,?,?,'Entrega directa','Ficticio','prueba','https://example.invalid/prueba')",params![client,job,chrono::Local::now().date_naive().to_string()]).map_err(err)?;
        let delivery_id = db.last_insert_rowid();
        db.execute("INSERT INTO scopes(client_id,original,token,created) VALUES (?,'Muestra','laboratorio',?)",params![client,chrono::Utc::now().to_rfc3339()]).map_err(err)?;
        db.execute("INSERT INTO scope_items(client_id,scope_id,position,job_id,kind,title) VALUES (?,?,0,?,'new',?)",params![client,db.last_insert_rowid(),job,name]).map_err(err)?;
        std::thread::sleep(std::time::Duration::from_millis(25));
        delivery::verify(&db, client, job, delivery_id, "Archivos ficticios")?;
        Ok(Self {
            lab,
            client,
            job,
            path,
            witness,
            payload,
            name,
        })
    }
    fn checked_root(&self) -> Result<storage_scan::SyncRoots> {
        let pin = Dir::pin(&self.path)?;
        use std::os::windows::ffi::OsStrExt;
        let volume = self.path.ancestors().last().ok_or("Volumen desconocido.")?;
        let wide: Vec<_> = volume.as_os_str().encode_wide().chain(Some(0)).collect();
        if unsafe { windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(wide.as_ptr()) } != 3 {
            return Err("La muestra requiere un disco fijo local.".into());
        }
        let cloud = location(pin.handle());
        let roots = storage_scan::SyncRoots::read().map_err(|registry| match &cloud {
            Err(other) => format!("{registry} {other}"),
            Ok(()) => registry,
        })?;
        storage_scan::safe_ancestors(&self.path, &roots)?;
        cloud?;
        for parent in self.path.ancestors() {
            storage_scan::check_markers(parent)?;
        }
        Ok(roots)
    }
    fn scan(&self, roots: &storage_scan::SyncRoots) -> Result<Row> {
        scan_with_roots(&self.lab, self.client, &AtomicBool::new(false), roots, None)?;
        list(&store::connect(&self.lab.db)?, self.client)?
            .into_iter()
            .find(|r| r.claims.iter().any(|c| c.job == self.job))
            .ok_or("Falta la carpeta de prueba.".into())
    }
    fn contents(&self) -> Result<()> {
        if fs::read(self.path.join(PIECE)).map_err(err)? != self.payload
            || fs::read(&self.witness).map_err(err)? != self.payload
            || fs::read_dir(&self.path).map_err(err)?.count() != 1
        {
            return Err("Contenido ficticio o testigo alterado.".into());
        }
        Ok(())
    }
    fn event(&self, db: &Connection, row: &Row, result: &str, detail: &str) -> Result<i64> {
        db.execute("INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail,bytes) VALUES(?,?,?,?,?,?,?,?)",params![self.client,row.id,row.path,self.job,chrono::Utc::now().to_rfc3339(),result,detail,row.bytes]).map_err(err)?;
        Ok(db.last_insert_rowid())
    }
    fn record_result(
        &self,
        tx: &rusqlite::Transaction<'_>,
        row: &Row,
        attempt: i64,
        shell_started: bool,
        result: &Result<()>,
    ) -> Result<()> {
        let (status, detail) = match result {
            Ok(()) => (
                "Envío a Papelera confirmado",
                "Windows devolvió un elemento de la Papelera. Origen ausente y testigo intacto.",
            ),
            Err(e) if !shell_started => ("Comprobación bloqueada", e.as_str()),
            Err(e) => ("Operación parcial o fallida", e.as_str()),
        };
        let updated=tx.execute(
            "UPDATE cleanup_history SET result=?,detail=? WHERE id=? AND client_id=? AND folder_id=? AND result=?",
            params![status, detail, attempt,self.client,row.id,PENDING],
        )
        .map_err(err)?;
        if updated != 1 {
            return Err("El intento ya está resuelto o pertenece a otra carpeta.".into());
        }
        if result.is_ok() {
            tx.execute("UPDATE storage_paths SET retired_at=?,state='Enviada a Papelera' WHERE client_id=? AND id=?",params![chrono::Utc::now().to_rfc3339(),self.client,row.id]).map_err(err)?;
            tx.execute(
                "UPDATE jobs SET availability='missing',checked_at=? WHERE client_id=? AND id=?",
                params![chrono::Utc::now().to_rfc3339(), self.client, self.job],
            )
            .map_err(err)?;
        }
        Ok(())
    }
    fn run(&self) -> Result<String> {
        let roots = match self.checked_root() {
            Ok(roots) => roots,
            Err(reason) => {
                let db = store::connect(&self.lab.db)?;
                let (_, day, folder, _) = store::location(&db, self.job)?;
                let relative = Path::new(&day).join(folder.ok_or("Muestra sin carpeta.")?);
                db.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk) VALUES (?,?,?,'Requiere revisión',?)",params![self.client,relative.to_str(),chrono::Utc::now().to_rfc3339(),reason]).map_err(err)?;
                let row = list(&db, self.client)?
                    .into_iter()
                    .find(|r| r.claims.iter().any(|c| c.job == self.job))
                    .ok_or("No se pudo registrar el bloqueo.")?;
                self.event(&db, &row, "Comprobación bloqueada", &reason)?;
                return Err(reason);
            }
        };
        let row = self.scan(&roots)?;
        let mut db = store::connect(&self.lab.db)?;
        cleanup::audit_folder(&self.lab, &db, self.client, &row, &row.checked, &roots)?;
        self.contents()?;
        let original = storage_scan::identity(Dir::pin(&self.path)?.handle())
            .map_err(err)?
            .0;
        self.event(
            &db,
            &row,
            "Comprobación correcta",
            "Ubicación local confirmada. Huella vigente y testigo presentes.",
        )?;
        let text=format!("{}\n{}\n{} bytes · 1 archivo · {}\nProducción finalizada · Entrega verificada · Revisar para limpieza.\n\n¿Enviar únicamente esta carpeta ficticia a la Papelera de Windows?",self.name,self.path.display(),self.payload.len(),row.checked);
        if prompt("Enviar muestra a Papelera", &text, MessageButtons::YesNo)
            != MessageDialogResult::Yes
        {
            self.event(
                &db,
                &row,
                "Operación cancelada",
                "Cancelación anterior a la llamada al Shell.",
            )?;
            return Ok("Operación cancelada por el usuario.".into());
        }
        let attempt = self.event(
            &db,
            &row,
            PENDING,
            "Intento autorizado. Consultar el resultado antes de repetir.",
        )?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(err)?;
        let mut shell_started = false;
        let result: Result<()> = (|| {
            let current = self.checked_root()?;
            let fresh = list(&tx, self.client)?
                .into_iter()
                .find(|r| r.id == row.id)
                .ok_or("La carpeta cambió.")?;
            let mut pins = recovery::pins(&self.lab, "Demo", Path::new(&row.path))?;
            cleanup::audit_folder(&self.lab, &tx, self.client, &fresh, &row.checked, &current)?;
            self.contents()?;
            // Preserve the identity handle and pin the parent chain throughout the Shell transfer.
            let target = fs::OpenOptions::new()
                .access_mode(0x80)
                .share_mode(1 | 4)
                .custom_flags(0x02200000)
                .open(&self.path)
                .map_err(err)?;
            if storage_scan::identity(&target).map_err(err)?.0 != original {
                return Err("La carpeta fue sustituida.".into());
            }
            let payload_pin = fs::OpenOptions::new()
                .read(true)
                .share_mode(1 | 4)
                .custom_flags(0x00200000)
                .open(self.path.join(PIECE))
                .map_err(err)?;
            if storage_scan::identity(&payload_pin).map_err(err)?.1 != 1 {
                return Err("Archivo ficticio compartido.".into());
            }
            self.contents()?;
            let leaf = pins.pop().ok_or("Falta la identidad de la carpeta.")?;
            native_recycle(leaf, &mut shell_started)?;
            verify_bin_identity(&target, &self.path, &self.payload)?;
            if self.path.try_exists().map_err(err)?
                || fs::read(&self.witness).map_err(err)? != self.payload
            {
                return Err(
                    "Windows devolvió un elemento, pero la ubicación o el testigo no coinciden."
                        .into(),
                );
            }
            Ok(())
        })();
        self.record_result(&tx, &row, attempt, shell_started, &result)?;
        tx.commit().map_err(err)?;
        result?;
        cleanup::open_recycle_bin()?;
        prompt("Restaurar la muestra",&format!("En la Papelera busca exactamente «{}», elige Restaurar y después pulsa Aceptar para comprobar el contenido.",self.name),MessageButtons::Ok);
        self.contents()?;
        if storage_scan::identity(Dir::pin(&self.path)?.handle())
            .map_err(err)?
            .0
            != original
        {
            return Err("La carpeta recuperada tiene otra identidad.".into());
        }
        let tx = db.transaction().map_err(err)?;
        self.event(
            &tx,
            &row,
            "Restauración comprobada",
            "Identidad y contenido de la muestra y del testigo comprobados.",
        )?;
        tx.execute("UPDATE storage_paths SET retired_at=NULL,state='Disponible' WHERE client_id=? AND id=?",params![self.client,row.id]).map_err(err)?;
        tx.commit().map_err(err)?;
        crate::inspect_folder(&self.lab, self.client, self.job)?;
        drop(db);
        let reopened = store::connect(&self.lab.db)?;
        let n:i64=reopened.query_row("SELECT count(*) FROM cleanup_history WHERE job_id=? AND result IN ('Envío a Papelera confirmado','Restauración comprobada')",[self.job],|r|r.get(0)).map_err(err)?;
        let linked:i64=reopened.query_row("SELECT count(*) FROM scope_items i JOIN jobs j ON (j.client_id,j.id)=(i.client_id,i.job_id) JOIN deliveries d ON (d.client_id,d.job_id)=(j.client_id,j.id) JOIN verifications v ON v.delivery_id=d.id WHERE j.client_id=? AND j.id=? AND j.folder=? AND j.availability='available' AND d.url='https://example.invalid/prueba'",params![self.client,self.job,self.name],|r|r.get(0)).map_err(err)?;
        if n != 2 || linked != 1 {
            return Err("Falta evidencia persistente tras reabrir SQLite.".into());
        }
        Ok("Envío y restauración comprobados. Identidad, contenido, testigo e historial verificados al reabrir la base.".into())
    }
}
fn verify_bin_identity(handle: &fs::File, original: &Path, payload: &[u8]) -> Result<()> {
    use windows_sys::Win32::Storage::FileSystem::GetFinalPathNameByHandleW;
    let mut buf = vec![0u16; 32768];
    let n = unsafe {
        GetFinalPathNameByHandleW(
            handle.as_raw_handle(),
            buf.as_mut_ptr(),
            buf.len() as u32,
            0,
        )
    } as usize;
    if n == 0 || n >= buf.len() {
        return Err("No se pudo comprobar el destino del objeto original.".into());
    }
    let raw = String::from_utf16(&buf[..n]).map_err(err)?;
    let path = Path::new(
        raw.strip_prefix(r"\\?\")
            .ok_or("Volumen de destino desconocido.")?,
    );
    let mut parts = path.components();
    if parts.next() != original.components().next()
        || parts.next() != Some(std::path::Component::RootDir)
        || !parts
            .next()
            .is_some_and(|v| v.as_os_str().eq_ignore_ascii_case("$Recycle.Bin"))
    {
        return Err(
            "La identidad original no se pudo localizar en la Papelera del volumen.".into(),
        );
    }
    if fs::read(path.join(PIECE)).map_err(err)? != payload {
        return Err("La muestra en Papelera no coincide con el original.".into());
    }
    Ok(())
}
fn shell_error(stage: &str, e: windows::core::Error) -> String {
    format!("Shell · {stage} · HRESULT 0x{:08X}.", e.code().0 as u32)
}
fn native_recycle(leaf: Dir, started: &mut bool) -> Result<()> {
    // Keep the leaf pinned during binding. Parent pins and the identity handle outlive the call.
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED)
            .ok()
            .map_err(|e| shell_error("inicializar COM", e))?;
        let result = (|| {
            let item: IShellItem =
                SHCreateItemFromParsingName(&HSTRING::from(leaf.path.as_os_str()), None)
                    .map_err(|e| shell_error("resolver la muestra", e))?;
            let parent = item
                .GetParent()
                .map_err(|e| shell_error("resolver el contenedor", e))?;
            let transfer: ITransferSource = parent
                .BindToHandler(None, &BHID_Transfer)
                .map_err(|e| shell_error("abrir proveedor de transferencia", e))?;
            let bin: IShellItem =
                SHGetKnownFolderItem(&FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT, None)
                    .map_err(|e| shell_error("resolver Papelera", e))?;
            drop(leaf);
            *started = true;
            let returned = transfer
                .RecycleItem(&item, &bin, 0)
                .map_err(|e| shell_error("RecycleItem", e))?;
            let dest = returned
                .GetParent()
                .map_err(|e| shell_error("consultar destino devuelto", e))?;
            if dest
                .Compare(&bin, SICHINT_CANONICAL.0 as u32)
                .map_err(|e| shell_error("comparar destino", e))?
                != 0
            {
                return Err("Windows no confirmó el destino Papelera.".into());
            }
            Ok(())
        })();
        CoUninitialize();
        result
    }
}
pub(crate) fn interactive() {
    if prompt(
        "Validar Papelera",
        "¿Crear una muestra ficticia y un testigo en un laboratorio temporal independiente?",
        MessageButtons::YesNo,
    ) != MessageDialogResult::Yes
    {
        return;
    }
    let result = (|| -> Result<String> {
        let base = tempfile::Builder::new()
            .prefix("CW-Prueba-")
            .tempdir()
            .map_err(err)?
            .keep();
        let result = Fixture::new(&base)
            .and_then(|f| f.run())
            .unwrap_or_else(|e| format!("Validación incompleta. {e}"));
        let mut receipt = format!(
            "Creative Workspace 0.4.2 · {}\n{result}\n",
            chrono::Utc::now().to_rfc3339()
        );
        if let Ok(db) = store::connect(&base.join("laboratorio.sqlite3")) {
            let mut q = db
                .prepare("SELECT started,result,detail FROM cleanup_history ORDER BY id")
                .map_err(err)?;
            for item in q
                .query_map([], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })
                .map_err(err)?
            {
                let (stamp, status, detail) = item.map_err(err)?;
                receipt.push_str(&format!("{stamp} · {status} · {detail}\n"));
            }
        }
        fs::write(base.join("resultado.txt"), receipt).map_err(err)?;
        Ok(format!(
            "{result}\n\nInforme y laboratorio:\n{}",
            base.display()
        ))
    })()
    .unwrap_or_else(|e| e);
    prompt("Resultado de la validación", &result, MessageButtons::Ok);
}

#[cfg(test)]
pub(crate) fn acceptance() -> Result<()> {
    let base = tempfile::Builder::new()
        .prefix("CW-Prueba-")
        .tempdir()
        .map_err(err)?
        .keep();
    let fixture = Fixture::new(&base)?;
    let result = fixture.run()?;
    if result.starts_with("Envío y restauración comprobados.") {
        Ok(())
    } else {
        Err(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn temp() -> tempfile::TempDir {
        tempfile::Builder::new()
            .prefix("CW-Prueba-")
            .tempdir()
            .unwrap()
    }
    #[test]
    fn native_location_probe_preserves_fixture_and_logs_denial() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        if let Err(e) = f.checked_root() {
            eprintln!("Preflight nativo bloqueado: {e}");
            assert!(f.run().is_err());
            let db = store::connect(&f.lab.db).unwrap();
            let status: String = db
                .query_row("SELECT result FROM cleanup_history", [], |r| r.get(0))
                .unwrap();
            assert_eq!(status, "Comprobación bloqueada");
        } else {
            eprintln!("Ubicación local comprobada. Falta la confirmación interactiva.");
        }
        f.contents().unwrap();
    }
    #[test]
    fn incomplete_attempt_remains_unconfirmed_on_restart() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        let roots = storage_scan::SyncRoots::default();
        let row = f.scan(&roots).unwrap();
        assert!(row.eligible, "{}", row.reason);
        let db = store::connect(&f.lab.db).unwrap();
        f.event(&db, &row, PENDING, "Prueba de interrupción")
            .unwrap();
        drop(db);
        let reopened = store::connect(&f.lab.db).unwrap();
        let result: String = reopened
            .query_row("SELECT result FROM cleanup_history", [], |r| r.get(0))
            .unwrap();
        assert_eq!(result, PENDING);
        assert!(list(&reopened, f.client)
            .unwrap()
            .iter()
            .all(|r| r.retired.is_none()));
        f.contents().unwrap();
    }
    #[test]
    fn uncertain_shell_result_preserves_links_and_rejects_duplicate_completion() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
        let mut db = store::connect(&f.lab.db).unwrap();
        let id = f
            .event(&db, &row, PENDING, "Prueba de resultado ambiguo")
            .unwrap();
        let tx = db.transaction().unwrap();
        f.record_result(
            &tx,
            &row,
            id,
            true,
            &Err("Falta confirmación del destino.".into()),
        )
        .unwrap();
        assert!(f.record_result(&tx, &row, id, true, &Ok(())).is_err());
        tx.commit().unwrap();
        drop(db);
        let db = store::connect(&f.lab.db).unwrap();
        let status: String = db
            .query_row("SELECT result FROM cleanup_history WHERE id=?", [id], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(status, "Operación parcial o fallida");
        assert!(list(&db, f.client)
            .unwrap()
            .iter()
            .all(|r| r.retired.is_none()));
        assert_eq!(
            db.query_row(
                "SELECT count(*) FROM deliveries WHERE job_id=? AND url IS NOT NULL",
                [f.job],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            1
        );
        f.contents().unwrap();
    }
    #[test]
    fn substituted_directory_with_identical_file_fails_audit() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        let roots = storage_scan::SyncRoots::default();
        let row = f.scan(&roots).unwrap();
        // Move only within the fresh fixture to reproduce a rename before revalidation.
        assert!(f.path.starts_with(tmp.path()));
        fs::rename(&f.path, tmp.path().join("anterior")).unwrap();
        fs::create_dir(&f.path).unwrap();
        fs::write(f.path.join(PIECE), &f.payload).unwrap();
        let db = store::connect(&f.lab.db).unwrap();
        assert!(cleanup::audit_folder(&f.lab, &db, f.client, &row, &row.checked, &roots).is_err());
        assert_eq!(fs::read(f.witness).unwrap(), f.payload);
    }
}

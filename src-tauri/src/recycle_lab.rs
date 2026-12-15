//! A generated fixture supports preflight and inspection without physical recycling.
use super::*;
use crate::delivery;
use rfd::{MessageButtons, MessageDialog, MessageDialogResult};
use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
use windows_sys::Win32::Storage::CloudFilters::{
    CfGetSyncRootInfoByHandle, CF_SYNC_ROOT_INFO_BASIC,
};

#[tauri::command]
pub fn launch_lab() -> Result<()> {
    std::process::Command::new(std::env::current_exe().map_err(err)?)
        .arg("--laboratorio-supervisado")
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
const PIECE: &str = "muestra.txt";
#[path = "recycle_diagnostic.rs"]
mod diagnostic;
#[cfg(test)]
#[path = "recycle_probe.rs"]
mod recycle_probe;
#[path = "supervised.rs"]
pub(crate) mod supervised;
#[cfg(test)]
const PENDING: &str = "Resultado pendiente de confirmar";
const RECYCLE_BLOCKED: &str =
    "Reciclaje bloqueado: Windows Shell no garantiza mover la identidad de carpeta verificada.";
struct Fixture {
    _base_pin: Dir,
    _parent_pin: Dir,
    lab: Lab,
    client: i64,
    job: i64,
    path: PathBuf,
    witness: PathBuf,
    business_history: String,
    backup_id: (u32, u64),
    source_id: (u32, u64),
    piece_id: (u32, u64),
    witness_id: (u32, u64),
    sibling_id: (u32, u64),
    payload: Vec<u8>,
}
impl Fixture {
    fn new(base: &Path) -> Result<Self> {
        let parent_pin =
            Dir::pin_app_data(base.parent().ok_or("Falta el padre del laboratorio.")?)?;
        let base_pin = Dir::pin_app_data(base)?;
        let suffix = base
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("Nombre temporal no disponible.")?
            .to_string();
        let name = format!("Encargo terminado {suffix}");
        let lab = Lab {
            environment: crate::workspace_roots::Environment::Laboratory,
            arena: base.join("Laboratorio"),
            db: base.join("laboratorio.sqlite3"),
            scan: Default::default(),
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
        let sibling = store::insert_job(&db, client, &day, "Encargo pendiente", true)?;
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
        db.execute("INSERT INTO scope_items(client_id,scope_id,position,job_id,kind,title) SELECT ?,id,1,?,'revision','Ajuste pendiente' FROM scopes WHERE client_id=? AND token='laboratorio'",params![client,sibling,client]).map_err(err)?;
        std::thread::sleep(std::time::Duration::from_millis(25));
        delivery::verify(&db, client, job, delivery_id, "Archivos ficticios")?;
        let backup_id = supervised::seed(&lab, &db, client, job, &day, &payload)?;
        let source_id = storage_scan::identity(Dir::pin(&path)?.handle())
            .map_err(err)?
            .0;
        let piece_id = diagnostic::file_id(&path.join(PIECE))?;
        let witness_id = diagnostic::file_id(&witness)?;
        let sibling_id = storage_scan::identity(
            Dir::pin(witness.parent().ok_or("Falta la carpeta testigo.")?)?.handle(),
        )
        .map_err(err)?
        .0;
        Ok(Self {
            _base_pin: base_pin,
            _parent_pin: parent_pin,
            business_history: supervised::business_digest(&db)?,
            backup_id,
            source_id,
            sibling_id,
            piece_id,
            witness_id,
            lab,
            client,
            job,
            path,
            witness,
            payload,
        })
    }
    fn pin_backup(&self) -> Result<(Vec<Dir>, fs::File)> {
        let held = recovery::pins(&self.lab, "Demo", Path::new("Recursos permanentes"))?;
        let path = held
            .last()
            .ok_or("Recurso ficticio ausente.")?
            .path
            .join(PIECE);
        let file = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .custom_flags(0x00200000)
            .open(&path)
            .map_err(err)?;
        if storage_scan::identity(&file).map_err(err)? != (self.backup_id, 1)
            || !diagnostic::matches(&path, self.backup_id, &self.payload)?
        {
            return Err("La copia de recuperación cambió.".into());
        }
        Ok((held, file))
    }
    fn require_recovery(&self, db: &Connection) -> Result<()> {
        if supervised::business_digest(db)? != self.business_history {
            return Err("Cambió el historial administrativo del laboratorio.".into());
        }
        let delivery_verified: bool = db.query_row("SELECT EXISTS(SELECT 1 FROM deliveries d JOIN verifications v ON v.delivery_id=d.id WHERE d.client_id=? AND d.job_id=? AND d.revision_id IS NULL AND d.token='prueba')",
            params![self.client,self.job], |r|r.get(0)).map_err(err)?;
        let pins = recovery::pins(&self.lab, "Demo", Path::new("Recursos permanentes"))?;
        let backup = pins
            .last()
            .ok_or("Falta el respaldo ficticio.")?
            .path
            .join(PIECE);
        if !delivery_verified || !diagnostic::matches(&backup, self.backup_id, &self.payload)? {
            return Err("Respaldo de la muestra o verificación manual sin acreditar.".into());
        }
        Ok(())
    }
    fn checked_root(&self) -> Result<storage_scan::SyncRoots> {
        let relative = self.relative_to_demo(&self.path)?;
        let pins = recovery::pins(&self.lab, "Demo", relative)?;
        let pin = pins.last().ok_or("Falta la muestra.")?;
        self.checked_volume(pin)?;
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
    fn checked_volume(&self, pin: &Dir) -> Result<()> {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{
            GetDriveTypeW, GetVolumeInformationByHandleW,
        };
        let volume = self.path.ancestors().last().ok_or("Volumen desconocido.")?;
        let wide: Vec<_> = volume.as_os_str().encode_wide().chain(Some(0)).collect();
        if unsafe { GetDriveTypeW(wide.as_ptr()) } != 3 {
            return Err("La muestra requiere un disco fijo local.".into());
        }
        let mut name = [0u16; 16];
        let ok = unsafe {
            GetVolumeInformationByHandleW(
                pin.handle().as_raw_handle(),
                std::ptr::null_mut(),
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                name.as_mut_ptr(),
                name.len() as u32,
            )
        };
        if ok == 0 {
            return Err(format!(
                "No se pudo comprobar el volumen: {}",
                std::io::Error::last_os_error()
            ));
        }
        if name[..5] != [b'N' as u16, b'T' as u16, b'F' as u16, b'S' as u16, 0] {
            return Err("La muestra requiere un volumen NTFS.".into());
        }
        Ok(())
    }
    fn relative_to_demo<'a>(&self, path: &'a Path) -> Result<&'a Path> {
        path.strip_prefix(self.lab.arena.join("Demo")).map_err(err)
    }
    fn scan(&self, roots: &storage_scan::SyncRoots) -> Result<Row> {
        scan_with_roots(&self.lab, self.client, &AtomicBool::new(false), roots, None)?;
        list(&store::connect(&self.lab.db)?, self.client)?
            .into_iter()
            .find(|r| r.claims.iter().any(|c| c.job == self.job))
            .ok_or("Falta la carpeta de prueba.".into())
    }
    fn witness_ok(&self) -> Result<bool> {
        let parent = self.witness.parent().ok_or("Falta la carpeta testigo.")?;
        let chain = recovery::pins(&self.lab, "Demo", self.relative_to_demo(parent)?)?;
        let sibling = chain.last().ok_or("Falta la carpeta testigo.")?;
        if storage_scan::identity(sibling.handle()).map_err(err)?.0 != self.sibling_id {
            return Ok(false);
        }
        diagnostic::matches(&self.witness, self.witness_id, &self.payload)
    }
    fn witness_state(&self) -> &'static str {
        match self.witness_ok() {
            Ok(true) => "íntegro",
            Ok(false) => "distinto",
            Err(_) => "sin comprobar",
        }
    }
    fn source_entry_exists(&self) -> Result<bool> {
        let parent = self
            .path
            .parent()
            .ok_or("Falta el contenedor de la muestra.")?;
        let chain = recovery::pins(&self.lab, "Demo", self.relative_to_demo(parent)?)?;
        entry_exists(
            chain.last().ok_or("Falta el contenedor de la muestra.")?,
            self.path
                .file_name()
                .ok_or("Falta el nombre de la muestra.")?,
        )
    }
    fn source_state(&self) -> &'static str {
        match self.source_entry_exists() {
            Ok(false) => "ausente",
            Ok(true) => match self.source_intact() {
                Ok(true) => "presente con el archivo original",
                _ => "presente, contenido sin confirmar",
            },
            Err(_) => "inaccesible",
        }
    }
    fn source_intact(&self) -> Result<bool> {
        let relative = self.relative_to_demo(&self.path)?;
        let chain = recovery::pins(&self.lab, "Demo", relative)?;
        let source = chain.last().ok_or("Falta la muestra.")?;
        Ok(
            storage_scan::identity(source.handle()).map_err(err)?.0 == self.source_id
                && diagnostic::matches(&source.path.join(PIECE), self.piece_id, &self.payload)?
                && fs::read_dir(&source.path)
                    .map_err(err)?
                    .collect::<std::io::Result<Vec<_>>>()
                    .map_err(err)?
                    .len()
                    == 1,
        )
    }
    fn contents(&self) -> Result<()> {
        if !self.source_intact()? || !self.witness_ok()? {
            return Err("Contenido ficticio o testigo alterado.".into());
        }
        Ok(())
    }
    fn event(&self, db: &Connection, row: &Row, result: &str, detail: &str) -> Result<i64> {
        db.execute("INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail,bytes) VALUES(?,?,?,?,?,?,?,?)",params![self.client,row.id,row.path,self.job,chrono::Utc::now().to_rfc3339(),result,detail,row.bytes]).map_err(err)?;
        Ok(db.last_insert_rowid())
    }
    #[cfg(test)]
    fn begin_attempt(&self, db: &Connection, row: &Row) -> Result<i64> {
        // One autocommitted reservation survives termination before the result transaction.
        let inserted=db.execute("INSERT INTO cleanup_history(client_id,folder_id,path,job_id,started,result,detail,bytes)
            SELECT ?1,?2,?3,?4,?5,?6,'Confirmación recibida. Resultado pendiente.',?7
            WHERE NOT EXISTS (SELECT 1 FROM cleanup_history WHERE client_id=?1 AND job_id=?4
            AND result IN (?6,'Resultado ambiguo','Operación parcial','Envío a Papelera confirmado'))",
            params![self.client,row.id,row.path,self.job,chrono::Utc::now().to_rfc3339(),PENDING,row.bytes]).map_err(err)?;
        if inserted != 1 {
            return Err("El intento anterior bloquea otro envío.".into());
        }
        Ok(db.last_insert_rowid())
    }
    #[cfg(test)]
    fn record_result(
        &self,
        tx: &rusqlite::Transaction<'_>,
        row: &Row,
        attempt: i64,
        shell_code: Option<u32>,
        partial: bool,
        result: &Result<String>,
    ) -> Result<()> {
        let (status, detail) = match result {
            Ok(detail) => ("Envío a Papelera confirmado", detail.as_str()),
            Err(e) if partial => ("Operación parcial", e.as_str()),
            Err(e) if shell_code.is_some_and(shell_cancelled) && self.contents().is_ok() => {
                ("Operación cancelada", e.as_str())
            }
            Err(e) if shell_code.is_none() => ("Comprobación bloqueada", e.as_str()),
            Err(e)
                if self.contents().is_ok()
                    && (completed_code(shell_code)
                        || shell_code.is_some_and(|hr| (hr as i32) < 0)) =>
            {
                ("Operación fallida", e.as_str())
            }
            Err(e) => ("Resultado ambiguo", e.as_str()),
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
    fn run(&self, selected: Option<(i64, &str)>) -> Result<String> {
        let roots = match self.checked_root() {
            Ok(roots) => roots,
            Err(reason) => {
                let db = store::connect(&self.lab.db)?;
                let (_, day, folder, _) = store::location(&db, self.job)?;
                let relative = Path::new(&day).join(folder.ok_or("Muestra sin carpeta.")?);
                db.execute("INSERT INTO storage_paths(client_id,relative,checked,state,risk) VALUES (?,?,?,'Requiere revisión',?) ON CONFLICT(client_id,relative) DO UPDATE SET checked=excluded.checked,state=excluded.state,risk=excluded.risk,digest=NULL",params![self.client,relative.to_str(),chrono::Utc::now().to_rfc3339(),reason]).map_err(err)?;
                let row = list(&db, self.client)?
                    .into_iter()
                    .find(|r| r.claims.iter().any(|c| c.job == self.job))
                    .ok_or("No se pudo registrar el bloqueo.")?;
                self.event(&db, &row, "Comprobación bloqueada", &reason)?;
                return Err(reason);
            }
        };
        self.verify_and_block(selected, &roots)
    }
    fn verify_and_block(
        &self,
        selected: Option<(i64, &str)>,
        roots: &storage_scan::SyncRoots,
    ) -> Result<String> {
        self.with_verified_sample(selected, roots, |db, row, _| {
            let detail = format!(
                "{RECYCLE_BLOCKED} Muestra, copia y testigo íntegros. {} bytes cada uno. SHA-256 {}.",
                self.payload.len(),
                diagnostic::sha(&self.payload),
            );
            self.event(db, row, "Comprobación bloqueada", &detail)?;
            Err(detail)
        })
    }
    fn with_verified_sample(
        &self,
        selected: Option<(i64, &str)>,
        roots: &storage_scan::SyncRoots,
        on_verified: impl FnOnce(&Connection, &Row, &Path) -> Result<String>,
    ) -> Result<String> {
        let db = store::connect(&self.lab.db)?;
        let previous: bool = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM cleanup_history WHERE job_id=?
                 AND result IN ('Envío a Papelera confirmado','Resultado pendiente de confirmar',
                                'Resultado ambiguo','Operación parcial'))",
                [self.job],
                |r| r.get(0),
            )
            .map_err(err)?;
        if previous {
            return Err(
                "Existe un intento anterior que requiere consulta. No se repetirá el envío.".into(),
            );
        }
        let row = if let Some((id, stamp)) = selected {
            list(&db, self.client)?
                .into_iter()
                .find(|r| {
                    r.id == id
                        && r.checked == stamp
                        && r.claims.len() == 1
                        && r.claims[0].job == self.job
                })
                .ok_or("Selección caducada o ajena al laboratorio.")?
        } else {
            self.scan(roots)?
        };
        if list(&db, self.client)?
            .iter()
            .any(|r| r.eligible && r.id != row.id)
        {
            return Err("Otra carpeta figura como candidata en el laboratorio.".into());
        }
        let pins = recovery::pins(&self.lab, "Demo", Path::new(&row.path))?;
        let leaf = pins.last().ok_or("Falta la identidad de la carpeta.")?;
        if leaf.path != self.path
            || storage_scan::identity(leaf.handle()).map_err(err)?.0 != self.source_id
        {
            return Err("La carpeta cambió de identidad.".into());
        }
        let _piece = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .custom_flags(0x00200000)
            .open(leaf.path.join(PIECE))
            .map_err(err)?;
        cleanup::audit_folder(&self.lab, &db, self.client, &row, &row.checked, roots)?;
        let _backup = self.pin_backup()?;
        self.require_recovery(&db)?;
        self.contents()?;
        on_verified(&db, &row, &leaf.path)
    }
}

fn entry_exists(parent: &Dir, name: &std::ffi::OsStr) -> Result<bool> {
    // Inspect only the final entry under a validated, pinned parent.
    match fs::symlink_metadata(parent.path.join(name)) {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(err(e)),
    }
}

#[cfg(test)]
fn confirm_transfer(
    code: Option<u32>,
    in_bin: bool,
    source_exists: bool,
    witness_ok: bool,
) -> Result<()> {
    if !completed_code(code) || !in_bin || source_exists || !witness_ok {
        return Err("Resultado sin confirmar. Revisa la evidencia física y el código individual antes de cualquier nuevo intento.".into());
    }
    Ok(())
}
#[cfg(test)]
fn completed_code(code: Option<u32>) -> bool {
    matches!(code, Some(0 | 0x00270008))
}
#[cfg(test)]
fn shell_cancelled(hr: u32) -> bool {
    matches!(
        hr,
        0x80270000 | 0x80270001 | 0x800704c7 | 0x80004004 | 0x00270005
    )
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
        let mut environment = String::new();
        let result = Fixture::new(&base)
            .and_then(|f| {
                environment = diagnostic::context(&f);
                let result = f.run(None);
                environment.push_str(&format!(
                    "\nInspección final. Origen {}. Testigo {}.",
                    f.source_state(),
                    f.witness_state()
                ));
                result
            })
            .unwrap_or_else(|e| format!("Validación incompleta. {e}"));
        let mut receipt = format!(
            "Creative Workspace {} · {}\n{environment}\n{result}\n",
            env!("CARGO_PKG_VERSION"),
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
mod tests {
    use super::*;
    fn temp() -> tempfile::TempDir {
        tempfile::Builder::new()
            .prefix("CW-Prueba-")
            .tempdir()
            .unwrap()
    }

    #[test]
    fn journal_survives_process_restart_with_confirmed_informational_result() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
        let mut db = store::connect(&f.lab.db).unwrap();
        let attempt = f
            .event(&db, &row, PENDING, "Fixture de persistencia")
            .unwrap();
        let tx = db.transaction().unwrap();
        f.record_result(
            &tx,
            &row,
            attempt,
            Some(0x00270008),
            false,
            &Ok("Evidencia sintética".into()),
        )
        .unwrap();
        tx.commit().unwrap();
        drop(db);
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "inventory::recycle_lab::tests::read_journal_worker",
                "--ignored",
            ])
            .env("CW_R3_TEST_DB", &f.lab.db)
            .output()
            .unwrap();
        assert!(
            child.status.success(),
            "{}",
            String::from_utf8_lossy(&child.stdout)
        );
        assert!(String::from_utf8_lossy(&child.stdout).contains("1 passed"));
    }
    #[test]
    #[ignore = "Auxiliar de lectura invocado desde la prueba de reinicio"]
    fn read_journal_worker() {
        let db = Connection::open_with_flags(
            std::env::var_os("CW_R3_TEST_DB").unwrap(),
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )
        .unwrap();
        let count:i64=db.query_row("SELECT count(*) FROM cleanup_history h JOIN storage_paths s ON s.id=h.folder_id JOIN jobs j ON j.id=h.job_id WHERE h.result='Envío a Papelera confirmado' AND s.retired_at IS NOT NULL AND j.availability='missing'",[],|r|r.get(0)).unwrap();
        assert_eq!(count, 1);
    }
    #[test]
    fn long_unicode_fixture_detects_byte_change() {
        let tmp = temp();
        let mut folder = tmp.path().to_owned();
        for _ in 0..12 {
            folder.push("Diseño de estación 日本");
            fs::create_dir(&folder).unwrap()
        }
        let file = folder.join("muestra.txt");
        fs::write(&file, b"abc").unwrap();
        let id = diagnostic::file_id(&file).unwrap();
        assert!(diagnostic::matches(&file, id, b"abc").unwrap());
        fs::write(&file, b"acb").unwrap();
        assert!(!diagnostic::matches(&file, id, b"abc").unwrap());
    }
    #[test]
    fn confirmation_requires_all_physical_evidence_for_both_success_codes() {
        for code in [
            Some(0),
            Some(0x00270008),
            Some(0x80270021),
            Some(0x0027000b),
            None,
        ] {
            for bin in [true, false] {
                for source in [true, false] {
                    for witness in [true, false] {
                        assert_eq!(
                            confirm_transfer(code, bin, source, witness).is_ok(),
                            matches!(code, Some(0 | 0x00270008)) && bin && !source && witness
                        );
                    }
                }
            }
        }
        assert_eq!(
            diagnostic::sha(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
    #[test]
    fn informational_completion_is_distinct_from_pending_cancel_and_failure() {
        assert!(completed_code(Some(0x00270008)));
        for code in [0x0027000b, 0x00270010, 0x80270021, 0x00270005, 1] {
            assert!(!completed_code(Some(code)))
        }
    }
    #[test]
    fn date_sharing_and_open_child_independently_block_a_fixture_rename() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        let date = f.path.parent().unwrap();
        let alternate = date.join("Comparación de handles");
        assert!(alternate.starts_with(tmp.path()) && f.path.starts_with(tmp.path()));
        let mut parent = Dir::pin(date).unwrap();
        let target = fs::OpenOptions::new()
            .access_mode(0x80)
            .share_mode(1 | 4)
            .custom_flags(0x02200000)
            .open(&f.path)
            .unwrap();
        let orig = storage_scan::identity(&target).unwrap().0;
        let before = fs::rename(&f.path, &alternate).unwrap_err();
        parent.allow_child_rename().unwrap();
        let child = fs::OpenOptions::new()
            .read(true)
            .share_mode(1 | 4)
            .open(f.path.join(PIECE))
            .unwrap();
        let open = fs::rename(&f.path, &alternate).unwrap_err();
        drop(child);
        fs::rename(&f.path, &alternate).unwrap();
        assert!(diagnostic::matches(&alternate.join(PIECE), f.piece_id, &f.payload).unwrap());
        assert_eq!(
            storage_scan::identity(Dir::pin(&alternate).unwrap().handle())
                .unwrap()
                .0,
            orig
        );
        assert!(fs::rename(date, tmp.path().join("Contenedor")).is_err());
        fs::rename(&alternate, &f.path).unwrap();
        f.contents().unwrap();
        eprintln!("Fixture Win32: padre restrictivo={:?}; TXT abierto={:?}; corregido=OK; identidad y testigo intactos",before.raw_os_error(),open.raw_os_error());
    }
    #[test]
    fn native_cancellation_requires_intact_source_and_witness() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        let row = f.scan(&storage_scan::SyncRoots::default()).unwrap();
        let mut db = store::connect(&f.lab.db).unwrap();
        let id = f
            .event(&db, &row, PENDING, "Cancelación de prueba")
            .unwrap();
        let tx = db.transaction().unwrap();
        f.record_result(
            &tx,
            &row,
            id,
            Some(0x80270000),
            false,
            &Err("Cancelación indicada por Windows".into()),
        )
        .unwrap();
        tx.commit().unwrap();
        drop(db);
        let db = store::connect(&f.lab.db).unwrap();
        assert_eq!(
            db.query_row("SELECT result FROM cleanup_history WHERE id=?", [id], |r| r
                .get::<_, String>(0))
                .unwrap(),
            "Operación cancelada"
        );
        assert!(list(&db, f.client)
            .unwrap()
            .iter()
            .all(|r| r.retired.is_none()));
        f.contents().unwrap();
    }
    #[test]
    fn same_bytes_with_new_identity_arent_evidence_of_recovery() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        fs::rename(&f.witness, tmp.path().join("testigo-original")).unwrap();
        fs::write(&f.witness, &f.payload).unwrap();
        assert!(!diagnostic::matches(&f.witness, f.witness_id, &f.payload).unwrap());
        assert!(f.contents().is_err());
    }
    #[test]
    fn native_location_probe_preserves_fixture_and_logs_denial() {
        let tmp = temp();
        let f = Fixture::new(tmp.path()).unwrap();
        match f.checked_root() {
            Err(e) => {
                eprintln!("Ubicación bloqueada: {e}");
                assert!(f.run(None).is_err());
            }
            Ok(roots) => {
                let blocked = f.verify_and_block(None, &roots).unwrap_err();
                assert!(blocked.starts_with(RECYCLE_BLOCKED), "{blocked}");
            }
        }
        let db = store::connect(&f.lab.db).unwrap();
        let status: String = db
            .query_row("SELECT result FROM cleanup_history", [], |r| r.get(0))
            .unwrap();
        assert_eq!(status, "Comprobación bloqueada");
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
            Some(0x0027000b),
            false,
            &Err("Falta confirmación del destino.".into()),
        )
        .unwrap();
        assert!(f
            .record_result(&tx, &row, id, Some(0), false, &Ok("prueba".into()))
            .is_err());
        tx.commit().unwrap();
        drop(db);
        let db = store::connect(&f.lab.db).unwrap();
        let status: String = db
            .query_row("SELECT result FROM cleanup_history WHERE id=?", [id], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(status, "Resultado ambiguo");
        let roots = storage_scan::SyncRoots::default();
        let repeated = f.verify_and_block(Some((row.id, &row.checked)), &roots);
        assert!(repeated.unwrap_err().contains("Existe un intento anterior"));
        assert!(f.begin_attempt(&db, &row).is_err());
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

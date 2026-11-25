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
const PIECE: &str = "muestra.txt";
#[path = "recycle_diagnostic.rs"]
mod diagnostic;
#[path = "supervised.rs"]
pub(crate) mod supervised;
const PENDING: &str = "Resultado pendiente de confirmar";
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
    name: String,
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
            name,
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
    fn witness_ok(&self) -> Result<bool> {
        let sibling = Dir::pin(self.witness.parent().ok_or("Falta la carpeta testigo.")?)?;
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
        // A dangling reparse point still occupies the historic name.
        match fs::symlink_metadata(&self.path) {
            Ok(_) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(err(e)),
        }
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
        let demo = self.lab.arena.join("Demo");
        let relative = self.path.strip_prefix(&demo).map_err(err)?;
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
        if store::connect(&self.lab.db)?.query_row("SELECT EXISTS(SELECT 1 FROM cleanup_history WHERE job_id=? AND result IN ('Envío a Papelera confirmado','Resultado pendiente de confirmar','Resultado ambiguo','Operación parcial'))",[self.job],|r|r.get::<_,bool>(0)).map_err(err)?{
            return Err("Existe un intento anterior que requiere consulta. No se repetirá el envío.".into())
        }
        let row = if let Some((id, stamp)) = selected {
            list(&store::connect(&self.lab.db)?, self.client)?
                .into_iter()
                .find(|r| {
                    r.id == id
                        && r.checked == stamp
                        && r.claims.len() == 1
                        && r.claims[0].job == self.job
                })
                .ok_or("Selección caducada o ajena al laboratorio.")?
        } else {
            self.scan(&roots)?
        };
        let mut db = store::connect(&self.lab.db)?;
        if list(&db, self.client)?
            .iter()
            .any(|r| r.eligible && r.id != row.id)
        {
            return Err("Otra carpeta figura como candidata en el laboratorio.".into());
        }
        cleanup::audit_folder(&self.lab, &db, self.client, &row, &row.checked, &roots)?;
        self.contents()?;
        self.require_recovery(&db)?;
        let hash = diagnostic::sha(&self.payload);
        let original = self.source_id;
        self.event(
            &db,
            &row,
            "Comprobación correcta",
            &format!(
                "Muestra y testigo comprobados: {} bytes cada uno. SHA-256 {hash}.",
                self.payload.len()
            ),
        )?;
        let text=format!("{}\n{}\n{} bytes · 1 archivo · {}\nProducción finalizada · Entrega verificada · Revisar para limpieza.\n\nEl laboratorio comprobó una copia independiente de muestra.txt en Recursos permanentes. Confirma que quieres usar esa copia para este ensayo.\n\n¿Enviar únicamente esta carpeta ficticia a la Papelera de Windows?",self.name,self.path.display(),self.payload.len(),row.checked);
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
        let attempt = self.begin_attempt(&db, &row)?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(err)?;
        let mut shell_code = None;
        let mut partial = false;
        let mut evidence = String::new();
        let result: Result<String> = (|| {
            let current = self.checked_root()?;
            let fresh = list(&tx, self.client)?
                .into_iter()
                .find(|r| r.id == row.id)
                .ok_or("La carpeta cambió.")?;
            let mut pins = recovery::pins(&self.lab, "Demo", Path::new(&row.path))?;
            cleanup::audit_folder(&self.lab, &tx, self.client, &fresh, &row.checked, &current)?;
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
            let leaf = pins.pop().ok_or("Falta la identidad de la carpeta.")?;
            pins.last_mut()
                .ok_or("Falta el contenedor de fecha.")?
                .allow_child_rename()?;
            if leaf.path != self.path
                || storage_scan::identity(leaf.handle()).map_err(err)?.0 != original
            {
                return Err("El elemento Shell no coincide con la muestra autorizada.".into());
            }
            let _backup_guard = self.pin_backup()?;
            let _sibling = Dir::pin(
                self.witness
                    .parent()
                    .ok_or("Falta el directorio testigo.")?,
            )?;
            let _witness_guard = fs::OpenOptions::new()
                .read(true)
                .share_mode(1)
                .custom_flags(0x00200000)
                .open(&self.witness)
                .map_err(err)?;
            let native = native_recycle(leaf, &mut shell_code, || {
                let current = self.checked_root()?;
                cleanup::audit_folder(&self.lab, &tx, self.client, &fresh, &row.checked, &current)?;
                self.require_recovery(&tx)?;
                self.contents()
            });
            let bin = verify_bin_identity(&target, &self.path, self.piece_id, &self.payload);
            let source = self.source_state();
            let witness = self.witness_state();
            partial = matches!(bin, Ok(false)) && source == "ausente";
            evidence = format!(
                "Origen {source}. Testigo {witness}. Papelera por identidad y contenido: {}.",
                if matches!(bin, Ok(true)) {
                    "confirmada"
                } else if source == "presente con el archivo original" {
                    "sin confirmar (archivo en origen)"
                } else {
                    "sin confirmar"
                }
            );
            let namespace = native?;
            confirm_transfer(
                shell_code,
                bin?,
                self.source_entry_exists()?,
                self.witness_ok()?,
            )?;
            Ok(format!(
                "RecycleItem HRESULT 0x{:08X}. {namespace}. {evidence}",
                shell_code.ok_or("Falta el resultado del Shell.")?
            ))
        })();
        let result = result.map_err(|e| {
            let native = shell_code
                .map(|hr| format!("Resultado individual 0x{hr:08X}."))
                .unwrap_or_default();
            format!("{e} {native} {evidence}").trim().to_owned()
        });
        self.record_result(&tx, &row, attempt, shell_code, partial, &result)?;
        tx.commit().map_err(err)?;
        result?;
        // Reopen SQLite before restoring to verify the retired state as well.
        drop(db);
        let mut db = store::connect(&self.lab.db)?;
        let retired = list(&db, self.client)?
            .into_iter()
            .find(|r| r.id == row.id)
            .ok_or("Falta el inventario tras reabrir.")?;
        self.require_recovery(&db)?;
        if retired.eligible || retired.retired.is_none() || retired.state != "Enviada a Papelera" {
            return Err("Estado posterior al envío sin confirmar.".into());
        }
        cleanup::open_recycle_bin()?;
        prompt("Restaurar la muestra",&format!("Reciclaje confirmado. El encargo pendiente permanece intacto. En la Papelera busca exactamente «{}», elige Restaurar y después pulsa Aceptar para comprobar el contenido.",self.name),MessageButtons::Ok);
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
            &format!("Muestra restaurada y testigo íntegro. Identidades, {} bytes y SHA-256 {hash} comprobados.",self.payload.len()),
        )?;
        tx.execute("UPDATE storage_paths SET retired_at=NULL,state='Disponible' WHERE client_id=? AND id=?",params![self.client,row.id]).map_err(err)?;
        tx.commit().map_err(err)?;
        crate::inspect_folder(&self.lab, self.client, self.job)?;
        drop(db);
        let reopened = store::connect(&self.lab.db)?;
        let n:i64=reopened.query_row("SELECT count(*) FROM cleanup_history WHERE job_id=? AND result IN ('Envío a Papelera confirmado','Restauración comprobada')",[self.job],|r|r.get(0)).map_err(err)?;
        let linked:i64=reopened.query_row("SELECT count(*) FROM scope_items i JOIN jobs j ON (j.client_id,j.id)=(i.client_id,i.job_id) JOIN deliveries d ON (d.client_id,d.job_id)=(j.client_id,j.id) JOIN verifications v ON v.delivery_id=d.id WHERE j.client_id=? AND j.id=? AND j.folder=? AND j.availability='available' AND d.url='https://example.invalid/prueba'",params![self.client,self.job,self.name],|r|r.get(0)).map_err(err)?;
        let revision:i64=reopened.query_row("SELECT count(*) FROM revisions r JOIN scope_items i ON i.scope_id=r.scope_id AND i.position=r.position AND i.job_id=r.job_id JOIN jobs j ON j.id=r.job_id WHERE r.client_id=? AND j.name='Encargo pendiente' AND j.production='pending'",[self.client],|r|r.get(0)).map_err(err)?;
        let relation: bool = reopened.query_row("SELECT EXISTS(SELECT 1 FROM job_relations WHERE client_id=? AND source_id=? AND kind='based_on')",params![self.client,self.job],|r|r.get(0)).map_err(err)?;
        self.require_recovery(&reopened)?;
        if n != 2 || linked != 1 || revision != 1 || !relation {
            return Err("Falta evidencia persistente tras reabrir SQLite.".into());
        }
        Ok("Envío y restauración comprobados. Identidad, contenido, testigo e historial verificados al reabrir la base.".into())
    }
}
fn verify_bin_identity(
    handle: &fs::File,
    original: &Path,
    piece_id: (u32, u64),
    payload: &[u8],
) -> Result<bool> {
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
    let dir = Dir::pin(path)?;
    if storage_scan::identity(dir.handle()).map_err(err)?.0
        != storage_scan::identity(handle).map_err(err)?.0
    {
        return Err("El destino físico cambió durante la comprobación.".into());
    }
    let names = fs::read_dir(path)
        .map_err(err)?
        .map(|entry| entry.map(|e| e.file_name()))
        .collect::<std::io::Result<Vec<_>>>()
        .map_err(err)?;
    if names.len() != 1 || names[0] != PIECE {
        return Ok(false);
    }
    diagnostic::matches(&path.join(PIECE), piece_id, payload)
}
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
fn completed_code(code: Option<u32>) -> bool {
    matches!(code, Some(0 | 0x00270008))
}
fn shell_cancelled(hr: u32) -> bool {
    matches!(
        hr,
        0x80270000 | 0x80270001 | 0x800704c7 | 0x80004004 | 0x00270005
    )
}
fn shell_error(stage: &str, e: windows::core::Error) -> String {
    format!("Shell · {stage} · HRESULT 0x{:08X}.", e.code().0 as u32)
}
fn native_recycle(
    leaf: Dir,
    code: &mut Option<u32>,
    revalidate: impl FnOnce() -> Result<()>,
) -> Result<&'static str> {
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
            // Shell binding may take time. All payload handles opened here close on return.
            revalidate()?;
            drop(leaf);
            // Capture the exact HRESULT before the projection maps positive status
            // codes to a nullable IShellItem. The COM call owns one output reference.
            use windows::core::Interface;
            let mut raw = std::ptr::null_mut();
            let hr = (transfer.vtable().RecycleItem)(
                transfer.as_raw(),
                item.as_raw(),
                bin.as_raw(),
                0,
                &mut raw,
            );
            *code = Some(hr.0 as u32);
            let returned = (!raw.is_null()).then(|| IShellItem::from_raw(raw));
            let cancel = shell_cancelled(hr.0 as u32);
            if hr.is_err() || cancel || matches!(hr.0 as u32, 0x0027000b | 0x00270010) {
                return Err(format!(
                    "Shell · RecycleItem · HRESULT 0x{:08X}. {}.",
                    hr.0 as u32,
                    if cancel {
                        "Cancelación indicada por Windows"
                    } else {
                        "Traslado sin confirmar"
                    }
                ));
            }
            // The Shell namespace representation may be absent for an informational
            // completion. Physical identity in the volume's recycle bin is mandatory.
            let namespace = returned
                .and_then(|item| item.GetParent().ok())
                .and_then(|dest| dest.Compare(&bin, SICHINT_CANONICAL.0 as u32).ok());
            Ok(match namespace {
                Some(0) => "Papelera reconocida por el Shell",
                Some(_) => "representación Shell diferente",
                None => "destino virtual sin resolver",
            })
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
            "Creative Workspace 0.4.5 · {}\n{environment}\n{result}\n",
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
    eprintln!("{}", diagnostic::context(&fixture));
    let result = fixture.run(None);
    eprintln!(
        "Origen {}. Testigo {}.",
        fixture.source_state(),
        fixture.witness_state()
    );
    let result = result?;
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
        if let Err(e) = f.checked_root() {
            eprintln!("Preflight nativo bloqueado: {e}");
            assert!(f.run(None).is_err());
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
            Some(0x80270021),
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
        assert_eq!(status, "Operación fallida");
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

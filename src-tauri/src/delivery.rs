use crate::{
    fsops::Result,
    store::{connect, err},
    Lab,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Policy {
    pub finished: bool,
    pub keep_local: bool,
    pub protected: bool,
    pub review_cleanup: bool,
}
#[derive(Deserialize)]
pub struct NewDelivery {
    pub revision: Option<i64>,
    pub date: String,
    pub medium: String,
    pub url: Option<String>,
    pub notes: String,
    pub token: String,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Delivery {
    pub id: i64,
    pub revision: Option<i64>,
    pub date: String,
    pub medium: String,
    pub url: Option<String>,
    pub notes: String,
    pub verified_at: Option<String>,
    pub verification: Option<String>,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Revision {
    pub id: i64,
    pub title: String,
    pub created: String,
    pub folder: Option<String>,
    pub scope: Option<i64>,
    pub accessible: bool,
    pub availability: Option<String>,
}
#[derive(Serialize)]
pub struct Detail {
    pub policy: Policy,
    pub original: Option<String>,
    pub accessible: bool,
    pub revisions: Vec<Revision>,
    pub deliveries: Vec<Delivery>,
}

pub fn require_job(db: &Connection, client: i64, job: i64) -> Result<()> {
    db.query_row(
        "SELECT 1 FROM jobs WHERE client_id=? AND id=?",
        params![client, job],
        |_| Ok(()),
    )
    .map_err(|_| "Encargo no disponible en este cliente.".into())
}
pub fn valid_url(raw: &str) -> Result<String> {
    let invalid = || "Usa un enlace HTTPS sin credenciales.".to_string();
    if raw.len() > 8192
        || raw
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || c == '\\')
    {
        return Err(invalid());
    }
    let u = tauri::Url::parse(raw).map_err(|_| invalid())?;
    if u.scheme() != "https"
        || !raw.to_ascii_lowercase().starts_with("https://")
        || u.host_str().is_none()
        || !u.username().is_empty()
        || u.password().is_some()
        || raw[8..]
            .split(['/', '?', '#'])
            .next()
            .unwrap_or("")
            .contains('@')
        || contains_credentials(&u)
    {
        return Err(invalid());
    }
    Ok(u.to_string())
}
fn contains_credentials(url: &tauri::Url) -> bool {
    fn sensitive(key: &str) -> bool {
        matches!(
            key.to_ascii_lowercase().as_str(),
            "password"
                | "passwd"
                | "api_key"
                | "apikey"
                | "authorization"
                | "token"
                | "access_token"
                | "refresh_token"
                | "id_token"
                | "client_secret"
                | "x-amz-security-token"
                | "x-amz-credential"
        )
    }
    if url.query_pairs().any(|(key, _)| sensitive(&key)) {
        return true;
    }
    // OAuth responses may put authentication data in the fragment.
    if let Some(fragment) = url.fragment() {
        let mut parsed = url.clone();
        parsed.set_query(Some(fragment));
        return parsed.query_pairs().any(|(key, _)| sensitive(&key));
    }
    false
}
pub fn record(db: &Connection, client: i64, job: i64, input: &NewDelivery) -> Result<i64> {
    let date = chrono::NaiveDate::parse_from_str(&input.date, "%Y-%m-%d")
        .map_err(|_| "Fecha de entrega inválida.")?;
    if date.to_string() != input.date
        || date > chrono::Local::now().date_naive()
        || input.notes.chars().count() > 4000
        || ![
            "Dropbox",
            "Google Drive",
            "Correo",
            "Entrega directa",
            "Otro",
        ]
        .contains(&input.medium.as_str())
        || input.token.len() != 36
        || !input
            .token
            .bytes()
            .all(|b| b.is_ascii_hexdigit() || b == b'-')
    {
        return Err("Revisa la fecha, el medio y las observaciones.".into());
    }
    let url = input
        .url
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(valid_url)
        .transpose()?;
    db.execute("INSERT INTO deliveries(client_id,job_id,revision_id,delivered_on,medium,url,notes,token) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(client_id,job_id,token) DO NOTHING",
      params![client,job,input.revision,input.date,input.medium,url,input.notes,input.token]).map_err(err)?;
    db.query_row("SELECT id FROM deliveries WHERE client_id=? AND job_id=? AND token=? AND revision_id IS ? AND delivered_on=? AND medium=? AND url IS ? AND notes=?",
      params![client,job,input.token,input.revision,input.date,input.medium,url,input.notes],|r|r.get(0)).map_err(|_|"Este envío ya existe con otros datos.".into())
}
pub fn verify(db: &Connection, client: i64, job: i64, id: i64, note: &str) -> Result<()> {
    if note.chars().count() > 2000 {
        return Err("Detalle de comprobación demasiado largo.".into());
    }
    let count=db.execute("INSERT INTO verifications(delivery_id,verified_at,detail) SELECT id,?,? FROM deliveries WHERE id=? AND client_id=? AND job_id=? ON CONFLICT(delivery_id) DO NOTHING",
        params![chrono::Local::now().to_rfc3339(),note,id,client,job]).map_err(err)?;
    if count == 0 {
        return Err("La entrega ya se verificó o no pertenece a este encargo.".into());
    }
    Ok(())
}
#[cfg(test)]
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Decision {
    Finished,
    KeepLocal,
    Protected,
    ReviewCleanup,
}
#[cfg(test)]
pub fn policy(db: &Connection, client: i64, job: i64, field: Decision, value: bool) -> Result<()> {
    let column = match field {
        Decision::Finished => "finished",
        Decision::KeepLocal => "keep_local",
        Decision::Protected => "protected",
        Decision::ReviewCleanup => "review_cleanup",
    };
    let sql = format!("UPDATE jobs SET {column}=? WHERE client_id=? AND id=?");
    if db.execute(&sql, params![value, client, job]).map_err(err)? != 1 {
        return Err("Encargo no disponible.".into());
    }
    Ok(())
}
pub fn detail(lab: &Lab, client: i64, job: i64) -> Result<Detail> {
    let mut db = connect(&lab.db)?;
    let tx = db.transaction().map_err(err)?;
    let policy=tx.query_row("SELECT finished,keep_local,protected,review_cleanup FROM jobs WHERE client_id=? AND id=?",params![client,job],|r|Ok(Policy{finished:r.get(0)?,keep_local:r.get(1)?,protected:r.get(2)?,review_cleanup:r.get(3)?})).map_err(err)?;
    let (root, day, folder, _) = crate::store::location(&tx, job)?;
    let original = folder.as_ref().map(|f| format!("{root}/{day}/{f}"));
    let available: Option<String> = tx.query_row(
        "SELECT availability FROM storage_availability WHERE client_id=? AND relative=? COLLATE NOCASE",
        params![client, folder.as_ref().map(|f| format!("{day}\\{f}"))], |r| r.get(0),
    ).optional().map_err(err)?;
    let accessible = available.as_deref().map_or_else(
        || original.is_some() && lab.folders(job).is_ok(),
        |state| state == "available",
    );
    let mut q=tx.prepare("SELECT r.id,r.title,r.created,r.relative_folder,r.scope_id,a.availability
        FROM revisions r LEFT JOIN storage_availability a ON a.client_id=r.client_id
        AND a.relative=replace(r.relative_folder,'/',char(92)) COLLATE NOCASE
        WHERE r.client_id=? AND r.job_id=? ORDER BY r.id DESC").map_err(err)?;
    let revisions = q
        .query_map(params![client, job], |r| {
            let folder: Option<String> = r.get(3)?;
            let observed: Option<String> = r.get(5)?;
            let available = observed.as_deref().map_or_else(
                || folder.as_ref().map_or(accessible, |f| crate::recovery::pins(lab, &root, std::path::Path::new(f)).is_ok()),
                |state| state == "available",
            );
            Ok(Revision {
                id: r.get(0)?,
                title: r.get(1)?,
                created: r.get(2)?,
                folder,
                accessible: available,
                availability: observed,
                scope: r.get(4)?,
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<_>>()
        .map_err(err)?;
    let mut q=tx.prepare("SELECT d.id,revision_id,delivered_on,medium,url,notes,verified_at,detail FROM deliveries d LEFT JOIN verifications v ON d.id=v.delivery_id WHERE client_id=? AND job_id=? ORDER BY delivered_on DESC,d.id DESC").map_err(err)?;
    let deliveries = q
        .query_map(params![client, job], |r| {
            Ok(Delivery {
                id: r.get(0)?,
                revision: r.get(1)?,
                date: r.get(2)?,
                medium: r.get(3)?,
                url: r.get(4)?,
                notes: r.get(5)?,
                verified_at: r.get(6)?,
                verification: r.get(7)?,
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<_>>()
        .map_err(err)?;
    Ok(Detail {
        policy,
        original,
        accessible,
        revisions,
        deliveries,
    })
}
#[tauri::command]
pub async fn job_detail(lab: State<'_, Lab>, client: i64, job: i64) -> Result<Detail> {
    detail(&lab, client, job)
}
#[tauri::command]
pub async fn record_delivery(
    _work: crate::update_guard::Work,
    lab: State<'_, Lab>,
    client: i64,
    job: i64,
    input: NewDelivery,
) -> Result<i64> {
    let _lease = lab.scan.write(client)?;
    record(&connect(&lab.db)?, client, job, &input)
}
#[tauri::command]
pub async fn verify_delivery(
    _work: crate::update_guard::Work,
    lab: State<'_, Lab>,
    client: i64,
    job: i64,
    id: i64,
    note: String,
) -> Result<()> {
    let _lease = lab.scan.write(client)?;
    verify(&connect(&lab.db)?, client, job, id, &note)
}
pub fn registered_url(db: &Connection, client: i64, job: i64, id: i64) -> Result<String> {
    let value: Option<String> = db
        .query_row(
            "SELECT url FROM deliveries WHERE id=? AND client_id=? AND job_id=?",
            params![id, client, job],
            |r| r.get::<_, Option<String>>(0),
        )
        .optional()
        .map_err(err)?
        .flatten();
    valid_url(&value.ok_or("Esta entrega no tiene enlace disponible.")?)
}
#[tauri::command]
pub async fn open_delivery(lab: State<'_, Lab>, client: i64, job: i64, id: i64) -> Result<()> {
    let url = registered_url(&connect(&lab.db)?, client, job, id)?;
    // Invoke the registered HTTPS handler with an explicit verb and no command interpreter.
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            hwnd: isize,
            verb: *const u16,
            file: *const u16,
            parameters: *const u16,
            directory: *const u16,
            show: i32,
        ) -> isize;
    }
    let verb: Vec<u16> = "open".encode_utf16().chain(Some(0)).collect();
    let target: Vec<u16> = url.encode_utf16().chain(Some(0)).collect();
    // SAFETY: both buffers are NUL-terminated and live for the synchronous call.
    let result = unsafe {
        ShellExecuteW(
            0,
            verb.as_ptr(),
            target.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            1,
        )
    };
    if result <= 32 {
        return Err("Windows no pudo abrir el enlace registrado.".into());
    }
    Ok(())
}

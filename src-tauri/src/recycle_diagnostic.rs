//! Diagnostics for the standalone, generated fixture. Never log SIDs or absolute paths.
use super::*;
use std::{
    io::{self, Read},
    os::windows::{
        fs::MetadataExt,
        io::{FromRawHandle, OwnedHandle},
    },
};
use windows_sys::Win32::{
    Foundation::HANDLE,
    Security::*,
    System::Threading::*,
    UI::WindowsAndMessaging::{GetShellWindow, GetWindowThreadProcessId},
};

fn payload_file(p: &Path) -> Result<fs::File> {
    let file = fs::OpenOptions::new()
        .read(true)
        .share_mode(1 | 4)
        .custom_flags(0x00200000)
        .open(p)
        .map_err(err)?;
    let meta = file.metadata().map_err(err)?;
    if !meta.is_file()
        || storage_scan::unsafe_attrs(meta.file_attributes())
        || storage_scan::identity(&file).map_err(err)?.1 != 1
    {
        return Err("Archivo ficticio compartido o especial.".into());
    }
    Ok(file)
}
pub(super) fn file_id(p: &Path) -> Result<(u32, u64)> {
    Ok(storage_scan::identity(&payload_file(p)?).map_err(err)?.0)
}
pub(super) fn sha(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
pub(super) fn matches(p: &Path, id: (u32, u64), expected: &[u8]) -> Result<bool> {
    let file = payload_file(p)?;
    if storage_scan::identity(&file).map_err(err)?.0 != id {
        return Ok(false);
    }
    let mut bytes = Vec::new();
    file.take(expected.len() as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    Ok(bytes.len() == expected.len() && bytes == expected && sha(&bytes) == sha(expected))
}

fn token(process: HANDLE) -> io::Result<OwnedHandle> {
    let mut h = std::ptr::null_mut();
    if unsafe { OpenProcessToken(process, TOKEN_QUERY, &mut h) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(unsafe { OwnedHandle::from_raw_handle(h) })
}
fn token_info(h: &OwnedHandle, class: TOKEN_INFORMATION_CLASS) -> io::Result<Vec<usize>> {
    let mut n = 0;
    unsafe { GetTokenInformation(h.as_raw_handle(), class, std::ptr::null_mut(), 0, &mut n) };
    if n == 0 {
        return Err(io::Error::last_os_error());
    }
    let mut data = vec![0usize; (n as usize).div_ceil(std::mem::size_of::<usize>())];
    if unsafe {
        GetTokenInformation(
            h.as_raw_handle(),
            class,
            data.as_mut_ptr().cast(),
            n,
            &mut n,
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(data)
}
fn integrity(token: &OwnedHandle) -> io::Result<u32> {
    let info = token_info(token, TokenIntegrityLevel)?;
    unsafe {
        let sid = (*info.as_ptr().cast::<TOKEN_MANDATORY_LABEL>()).Label.Sid;
        let count = *GetSidSubAuthorityCount(sid);
        if count == 0 {
            return Err(io::Error::other("Integridad desconocida"));
        }
        Ok(*GetSidSubAuthority(sid, (count - 1).into()))
    }
}
fn explorer(token_self: &OwnedHandle) -> io::Result<String> {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(GetShellWindow(), &mut pid) };
    if pid == 0 {
        return Err(io::Error::other("Sesión sin Explorador"));
    }
    let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if process.is_null() {
        return Err(io::Error::last_os_error());
    }
    let process = unsafe { OwnedHandle::from_raw_handle(process) };
    let explorer = token(process.as_raw_handle())?;
    let first = token_info(token_self, TokenUser)?;
    let second = token_info(&explorer, TokenUser)?;
    let same = unsafe {
        EqualSid(
            (*first.as_ptr().cast::<TOKEN_USER>()).User.Sid,
            (*second.as_ptr().cast::<TOKEN_USER>()).User.Sid,
        )
    } != 0;
    Ok(format!(
        "misma cuenta que Explorador={same}, integridad Explorador=0x{:X}",
        integrity(&explorer)?
    ))
}
fn probe(path: &Path, access: u32) -> String {
    match fs::OpenOptions::new()
        .access_mode(access)
        .share_mode(7)
        .custom_flags(0x02200000)
        .open(path)
    {
        Ok(_) => "permitido".into(),
        Err(e) => format!("Win32 {}", e.raw_os_error().unwrap_or(0)),
    }
}
pub(super) fn context(f: &Fixture) -> String {
    let identity = (|| -> io::Result<String> {
        let own = token(unsafe { GetCurrentProcess() })?;
        Ok(format!(
            "integridad proceso=0x{:X}, {}",
            integrity(&own)?,
            explorer(&own).unwrap_or_else(|_| "Explorador sin consultar".into())
        ))
    })()
    .unwrap_or_else(|_| "identidad sin consultar".into());
    let attrs = |p: &Path| {
        fs::symlink_metadata(p)
            .map(|m| format!("0x{:X}", m.file_attributes()))
            .unwrap_or_else(|_| "desconocidos".into())
    };
    format!("Laboratorio temporal · COM STA · ITransferSource::RecycleItem · un elemento · {identity}.\nDerechos de apertura antes de fijar rutas: DELETE origen={}, FILE_DELETE_CHILD padre={}. Atributos origen={}, padre={}, TXT={}.",
        probe(&f.path,0x10000),probe(f.path.parent().expect("fixture has date parent"),0x40),attrs(&f.path),attrs(f.path.parent().unwrap()),attrs(&f.path.join(PIECE)))
}

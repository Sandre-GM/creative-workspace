//! Exercise the Shell recycle-only interface on a newly generated fixture. No path parameter or IPC entry.
use windows::{
    core::{Result, HSTRING},
    Win32::{
        System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::Shell::{
            BHID_Transfer, FOLDERID_RecycleBinFolder, IShellItem, ITransferSource,
            SHCreateItemFromParsingName, SHGetKnownFolderItem, KF_FLAG_DEFAULT,
        },
    },
};
#[test]
#[ignore = "native recycle-bin acceptance: sends one generated test folder to Windows Recycle Bin"]
fn recycle_generated_fixture_only() {
    // Keep the fixture on failure so the original and sibling can be inspected.
    let tmp = tempfile::tempdir().unwrap().keep();
    eprintln!("Laboratorio temporal de aceptación: {}", tmp.display());
    let src = tmp.join("Prueba de reciclaje");
    std::fs::create_dir(&src).unwrap();
    let sibling = tmp.join("Conservar");
    std::fs::write(&sibling, b"testigo").unwrap();
    std::fs::write(src.join("demostracion.txt"), "Material ficticio").unwrap();
    crate::storage_scan::safe_ancestors(&src, &crate::storage_scan::SyncRoots::read().unwrap())
        .unwrap();
    // COM interfaces are scoped to the initialized apartment. RecycleItem has no permanent-delete fallback.
    let result = unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok().unwrap();
        let result = (|| -> Result<()> {
            let item: IShellItem =
                SHCreateItemFromParsingName(&HSTRING::from(src.as_os_str()), None)?;
            let parent = item.GetParent()?;
            let transfer: ITransferSource = parent.BindToHandler(None, &BHID_Transfer)?;
            let bin: IShellItem =
                SHGetKnownFolderItem(&FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT, None)?;
            let recycled = transfer.RecycleItem(&item, &bin, 0)?;
            let actual = recycled.GetParent()?;
            assert_eq!(
                actual.Compare(&bin, windows::Win32::UI::Shell::SICHINT_CANONICAL.0 as u32)?,
                0
            );
            Ok(())
        })();
        CoUninitialize();
        result
    };
    result.unwrap();
    assert!(!src.try_exists().unwrap());
    assert_eq!(std::fs::read(sibling).unwrap(), b"testigo");
}

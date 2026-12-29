use super::*;
use sha2::{Digest, Sha256};
use std::path::Path;
use tauri::utils::config::AppDirectoriesOverride;

// Only the test executable can redirect the Windows profile. The packaged
// executable has neither this entry point nor a data-directory argument.
#[test]
#[ignore = "Necesita WebView2 y una sesión gráfica Windows"]
fn private_profile_restart() {
    const CHILD: &str = "CW_TEST_DISTRIBUTION_CHILD";
    if let Some(temp) = std::env::var_os(CHILD) {
        let temp = PathBuf::from(temp);
        assert!(temp.starts_with(std::env::temp_dir()));
        assert_eq!(fs::read(temp.join("fixture")).unwrap(), b"H5.8-B");
        if std::env::var_os("CW_TEST_RESOLVE_ONLY").is_some() {
            check_default_directory();
        } else {
            run_fixture(&temp);
        }
        return;
    }

    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join("fixture"), b"H5.8-B").unwrap();
    for resolve_only in [true, false, false] {
        let mut child = Command::new(std::env::current_exe().unwrap());
        if resolve_only {
            child.env("CW_TEST_RESOLVE_ONLY", "1");
        }
        let result = child
            .args([
                "--exact",
                "tests_distribution::private_profile_restart",
                "--ignored",
                "--nocapture",
            ])
            .env(CHILD, temp.path())
            .status()
            .unwrap();
        assert!(result.success());
    }
}

fn check_default_directory() {
    let mut context = tauri::generate_context!();
    assert!(context.config().app.app_directories_override.is_none());
    // Resolve the shipping configuration without creating a WebView or opening SQLite.
    context.config_mut().app.windows.clear();
    let app = tauri::Builder::default()
        .any_thread()
        .build(context)
        .unwrap();
    let resolved = app.path().app_local_data_dir().unwrap();
    assert_eq!(
        resolved,
        app.path()
            .local_data_dir()
            .unwrap()
            .join(&app.config().identifier)
    );
    println!(
        "Directorio predeterminado verificado: %LOCALAPPDATA%\\{}",
        app.config().identifier
    );
}

fn run_fixture(temp: &Path) {
    let launch = std::time::Instant::now();
    assert!(std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none());
    let mut context = tauri::generate_context!();
    let id = context.config().identifier.clone();
    let data = temp.join(&id);
    context.config_mut().app.app_directories_override =
        Some(AppDirectoriesOverride::Root(data.clone()));
    let window = &mut context.config_mut().app.windows[0];
    window.visible = false;
    window.url = tauri::WebviewUrl::External("about:blank".parse().unwrap());
    let restarting = data.join("EBWebView").is_dir();
    let root = temp.join(format!("Estudio ficticio {id}"));
    let (sender, receiver) = std::sync::mpsc::channel();
    let app = tauri::Builder::default()
        .any_thread()
        .manage(Mutex::new(()))
        .manage(PendingRoot::default())
        .setup(move |app| {
            println!("fixture_setup_ms={} restarting={restarting}", launch.elapsed().as_millis());
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    assert_eq!(handle.path().app_local_data_dir().unwrap(), data);
                    tauri::async_runtime::block_on(check_session(
                        &handle, &data, &root, restarting,
                    ));
                }));
                sender.send(result).unwrap();
                handle.exit(0);
            });
            Ok(())
        })
        .build(context)
        .unwrap();
    app.run_return(|_, _| {});
    receiver.recv().unwrap().unwrap();
    assert!(temp.join(id).join("EBWebView/Default").is_dir());
}

async fn check_session(app: &tauri::AppHandle, data: &Path, root: &Path, restarting: bool) {
    let start = std::time::Instant::now();
    let status = initialize(crate::update_guard::Work::test(), app.clone(), "probe".into()).await.unwrap();
    if restarting {
        assert_eq!(status, "ready");
    } else {
        assert_eq!(status, "new");
        initialize(crate::update_guard::Work::test(), app.clone(), "continue".into()).await.unwrap();
        assert!(clients(app.state()).await.unwrap().is_empty());
    }
    println!("fixture_initialize_us={} restarting={restarting}", start.elapsed().as_micros());
    let lab = app.state::<Lab>();
    let lab_mode = cfg!(feature = "laboratory");
    let expected = if lab_mode {
        data.to_path_buf()
    } else {
        data.join("Operativo")
    };
    assert_eq!(lab.db, expected.join(upgrade::ACTIVE));
    assert_eq!(data.join("Laboratorio").exists(), lab_mode);
    let material = if lab_mode {
        lab.arena.join("Estudio Demo")
    } else {
        root.to_owned()
    };
    if !restarting {
        let selected = if lab_mode {
            "Estudio Demo".to_owned()
        } else {
            fs::create_dir(&material).unwrap();
            let selected = SelectedRoot::from_picker(&lab, &material).unwrap();
            let path = selected.path().to_owned();
            *app.state::<PendingRoot>().lock().unwrap() = Some(selected);
            path
        };
        let client = create_client(crate::update_guard::Work::test(), app.state(), app.state(), "Bruma ficticia".into(), selected)
            .await
            .unwrap();
        register_job(crate::update_guard::Work::test(), app.state(), client, "Portada ficticia".into())
            .await
            .unwrap();
    }
    let clients = clients(app.state()).await.unwrap();
    assert_eq!(clients.len(), 1);
    assert_eq!(clients[0].name, "Bruma ficticia");
    let jobs = jobs(app.state(), clients[0].id).await.unwrap();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].name, "Portada ficticia");
    let witness = material
        .join(&jobs[0].day)
        .join(jobs[0].folder.as_ref().unwrap())
        .join("muestra.txt");
    let original = b"Material creativo ficticio H5.8-B";
    if !restarting {
        fs::write(&witness, original).unwrap();
    }
    let hash = Sha256::digest(fs::read(witness).unwrap());
    assert_eq!(hash, Sha256::digest(original));
    let db = store::connect(&lab.db).unwrap();
    let check: String = db
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .unwrap();
    let fk: i64 = db
        .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!((check.as_str(), fk), ("ok", 0));
    let hex: String = hash.iter().map(|byte| format!("{byte:02x}")).collect();
    println!("{} | reinicio={restarting} | SQLite={} | WebView2=EBWebView/Default | cliente={} encargo={} | integrity=ok FK=0 | SHA256={hex}",
        app.config().identifier, lab.db.strip_prefix(data).unwrap().display(), clients[0].id, jobs[0].id);
}

#[cfg(all(feature = "laboratory", feature = "custom-protocol"))]
#[tauri::command]
fn timing_ready(sender: State<'_, std::sync::mpsc::Sender<f64>>, navigation_ms: f64) {
    let _ = sender.send(navigation_ms);
}

// Runs only in the test binary, using the compiled local frontend and a new WebView profile.
#[cfg(all(feature = "laboratory", feature = "custom-protocol"))]
#[test]
#[ignore = "medición de arranque WebView2 con frontend integrado y perfil temporal"]
fn bench_webview_workspace() {
    use std::time::{Duration, Instant};
    assert!(std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none());
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("perfil");
    fs::create_dir_all(data.join("Laboratorio").join("Demo")).unwrap();
    let db = upgrade::prepare(&data, None).unwrap();
    let connection = store::connect(&db).unwrap();
    let client = store::add_client(&connection, "Cliente ficticio", "Demo").unwrap();
    store::insert_job(&connection, client, "11-20-26", "Cartel de cronometraje", false).unwrap();
    drop(connection);
    let mut context = tauri::generate_context!();
    context.config_mut().app.app_directories_override = Some(AppDirectoriesOverride::Root(data));
    let window = &mut context.config_mut().app.windows[0];
    window.visible = false;
    window.label = "laboratorio-principal".into();
    let (send, receive) = std::sync::mpsc::channel::<f64>();
    let start = Instant::now();
    let app = tauri::Builder::default().any_thread().manage(Mutex::new(())).manage(send)
        .invoke_handler(tauri::generate_handler![initialize, clients, jobs, list_scopes,
            memberships::list_scope_memberships, timing_ready])
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                webview.eval(r#"(() => {
                    const ready = () => Array.from(document.querySelectorAll('button'))
                        .some(b => b.textContent.includes('Cartel de cronometraje') && !b.disabled);
                    const report = () => window.__TAURI_INTERNALS__.invoke('timing_ready', {navigationMs: performance.now()});
                    if (ready()) { report(); return; }
                    const watcher = new MutationObserver(() => {
                        if (ready()) { watcher.disconnect(); report(); }
                    });
                    watcher.observe(document.body, {childList:true, subtree:true});
                })()"#).unwrap();
            }
        }).build(context).unwrap();
    let handle = app.handle().clone();
    let result = std::thread::spawn(move || {
        let ready = receive.recv_timeout(Duration::from_secs(20));
        let elapsed = start.elapsed();
        handle.exit(0);
        (ready, elapsed)
    });
    app.run_return(|_, _| {});
    let (navigation, elapsed) = result.join().unwrap();
    println!("workspace_ready_ms={} navigation_ms={:.1}", elapsed.as_millis(), navigation.unwrap());
}

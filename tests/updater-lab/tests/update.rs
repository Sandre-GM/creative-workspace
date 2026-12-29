#![cfg(all(windows, target_arch = "x86_64"))]

use serde_json::json;
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    net::{TcpListener, TcpStream},
    path::Path,
    process::Command,
    thread,
    time::Duration,
};
use tauri::test::{mock_builder, mock_context, noop_assets, MockRuntime};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

const VERSION: &str = "0.1.1";
const SETUP: &str = "cw-updater-lab-x64-setup.exe";
const TIMEOUT: Duration = Duration::from_secs(4);

struct Package {
    bytes: Vec<u8>,
    signature: String,
    pubkey: String,
}

fn package(dir: &Path) -> Package {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let nsis = root.join("src-tauri/target/cw-d2-tools/nsis-3.13/makensis.exe");
    fs::write(dir.join("test.nsi"), include_bytes!("test.nsi")).unwrap();
    let output = Command::new(nsis)
        .args(["/V2", "test.nsi"])
        .current_dir(dir)
        .output()
        .expect("Instala el compilador de prueba según el protocolo D.2");
    assert!(
        output.status.success(),
        "NSIS: {}",
        String::from_utf8_lossy(&output.stderr)
    );

    let cli = root.join("node_modules/@tauri-apps/cli/tauri.js");
    let sign = |args: &[&str]| {
        let output = Command::new("node")
            .arg(&cli)
            .args(args)
            .env_remove("TAURI_SIGNING_PRIVATE_KEY")
            .env_remove("TAURI_SIGNING_PRIVATE_KEY_PATH")
            .env_remove("TAURI_SIGNING_PRIVATE_KEY_PASSWORD")
            .env_remove("TAURI_PRIVATE_KEY")
            .env_remove("TAURI_PRIVATE_KEY_PATH")
            .env_remove("TAURI_PRIVATE_KEY_PASSWORD")
            .current_dir(dir)
            .output()
            .expect("Instala las dependencias bloqueadas de npm antes del ensayo");
        assert!(
            output.status.success(),
            "El firmante de Tauri falló en la muestra temporal"
        );
    };
    sign(&["signer", "generate", "--ci", "-w", "cw-updater-test.key"]);
    sign(&[
        "signer",
        "sign",
        "-f",
        "cw-updater-test.key",
        "-p",
        "",
        "--app-version",
        VERSION,
        SETUP,
    ]);
    Package {
        bytes: fs::read(dir.join(SETUP)).unwrap(),
        signature: fs::read_to_string(dir.join(format!("{SETUP}.sig"))).unwrap(),
        pubkey: fs::read_to_string(dir.join("cw-updater-test.key.pub")).unwrap(),
    }
}

fn serve(
    listener: TcpListener,
    respond: impl FnOnce(&str, TcpStream) + Send + 'static,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let started = std::time::Instant::now();
        let mut stream = loop {
            match listener.accept() {
                Ok((stream, _)) => break stream,
                Err(error)
                    if error.kind() == std::io::ErrorKind::WouldBlock
                        && started.elapsed() < TIMEOUT =>
                {
                    thread::sleep(Duration::from_millis(5));
                }
                Err(error) => panic!("La prueba no recibió la petición de loopback: {error}"),
            }
        };
        stream.set_read_timeout(Some(TIMEOUT)).unwrap();
        stream.set_write_timeout(Some(TIMEOUT)).unwrap();
        let mut request = String::new();
        let mut reader = BufReader::new(&mut stream);
        reader.read_line(&mut request).unwrap();
        loop {
            let mut header = String::new();
            if reader.read_line(&mut header).unwrap() == 0 || header == "\r\n" {
                break;
            }
        }
        respond(request.split_whitespace().nth(1).unwrap(), stream);
    })
}

fn loopback() -> TcpListener {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    listener
}

fn manifest(version: &str, url: &str, signature: &str) -> Vec<u8> {
    serde_json::to_vec(&json!({
        "version": version,
        "notes": "Muestra ficticia de D.2",
        "platforms": {"windows-x86_64": {"url": url, "signature": signature}}
    }))
    .unwrap()
}

fn reply(mut stream: TcpStream, media: &str, body: &[u8]) {
    write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: {media}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).unwrap();
    let (start, end) = body.split_at(body.len() / 2);
    stream.write_all(start).unwrap();
    if media == "application/octet-stream" {
        thread::sleep(Duration::from_millis(25));
    }
    stream.write_all(end).unwrap();
}

async fn check(
    app: &tauri::App<MockRuntime>,
    endpoint: String,
) -> tauri_plugin_updater::Result<Option<Update>> {
    app.updater_builder()
        .endpoints(vec![endpoint.parse().unwrap()])?
        .no_proxy()
        .timeout(TIMEOUT)
        .build()?
        .check()
        .await
}

async fn check_manifest(
    app: &tauri::App<MockRuntime>,
    body: Vec<u8>,
) -> tauri_plugin_updater::Result<Option<Update>> {
    let listener = loopback();
    let endpoint = format!("http://{}/latest.json", listener.local_addr().unwrap());
    let server = serve(listener, move |path, stream| {
        assert_eq!(path, "/latest.json");
        reply(stream, "application/json", &body);
    });
    let result = check(app, endpoint).await;
    server.join().unwrap();
    result
}

async fn fetch_package(
    app: &tauri::App<MockRuntime>,
    announced: &str,
    signature: &str,
    bytes: Vec<u8>,
) -> tauri_plugin_updater::Result<Vec<u8>> {
    let listener = loopback();
    let url = format!("http://{}/{SETUP}", listener.local_addr().unwrap());
    let update = check_manifest(app, manifest(announced, &url, signature))
        .await?
        .unwrap();
    assert_eq!(update.version, announced);
    assert_eq!(update.body.as_deref(), Some("Muestra ficticia de D.2"));
    let expected = bytes.len();
    let server = serve(listener, move |path, stream| {
        assert_eq!(path, format!("/{SETUP}"));
        reply(stream, "application/octet-stream", &bytes);
    });
    let mut received = 0;
    let mut complete = false;
    let result = update
        .download(
            |chunk, total| {
                assert!(chunk > 0);
                assert_eq!(total, Some(expected as u64));
                received += chunk;
                assert!(received <= expected);
            },
            || complete = true,
        )
        .await;
    server.join().unwrap();
    assert!(complete);
    assert_eq!(received, expected);
    eprintln!("Progreso: {received} de {expected} bytes ({announced})");
    result
}

#[test]
fn native_updater_uses_only_loopback_and_rejects_invalid_updates() {
    let temp = tempfile::Builder::new()
        .prefix("cw-updater-test-")
        .tempdir()
        .unwrap();
    let package = package(temp.path());
    let mut context = mock_context(noop_assets());
    context.config_mut().identifier = "org.creativeworkspace.updater-test".into();
    context.config_mut().plugins.0.insert(
        "updater".into(),
        json!({
            "pubkey": package.pubkey,
            "dangerousInsecureTransportProtocol": true,
            "requireSignedVersion": true,
            "windows": {"installMode": "passive"}
        }),
    );
    let app = mock_builder()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(context)
        .unwrap();
    assert_eq!(app.package_info().version.to_string(), "0.1.0");
    assert!(matches!(app.updater(), Err(Error::EmptyEndpoints)));

    tauri::async_runtime::block_on(async {
        let unchanged = manifest("0.1.0", "http://127.0.0.1:1/unused.exe", &package.signature);
        assert!(check_manifest(&app, unchanged).await.unwrap().is_none());
        assert!(matches!(
            check_manifest(&app, b"{\"version\":\"invalid\"}".to_vec()).await,
            Err(Error::Serialization(_))
        ));

        let disconnected = loopback();
        let endpoint = format!("http://{}/latest.json", disconnected.local_addr().unwrap());
        let offline = serve(disconnected, |_, stream| drop(stream));
        assert!(matches!(
            check(&app, endpoint).await,
            Err(Error::Reqwest(_))
        ));
        offline.join().unwrap();

        let downloaded = fetch_package(&app, VERSION, &package.signature, package.bytes.clone())
            .await
            .unwrap();
        assert_eq!(downloaded, package.bytes);

        let mut altered = package.bytes.clone();
        altered[0] ^= 1;
        assert!(matches!(
            fetch_package(&app, VERSION, &package.signature, altered).await,
            Err(Error::Minisign(_))
        ));
        assert!(matches!(
            fetch_package(&app, "0.1.2", &package.signature, package.bytes).await,
            Err(Error::SignedVersionMismatch { .. })
        ));
    });
    temp.close().unwrap();
}

#[test]
fn https_validates_test_ca_and_downloads_the_signed_installer() {
    use std::process::Stdio;
    let temp = tempfile::Builder::new()
        .prefix("cw-updater-test-")
        .tempdir()
        .unwrap();
    let package = package(temp.path());
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts/update-acceptance.mjs");
    let mut server = Command::new("node")
        .arg(script)
        .arg("--https-fixture")
        .arg(temp.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    // Closing stdin stops the server, including if an assertion unwinds.
    let stop = server.stdin.take().unwrap();
    let mut endpoint = String::new();
    BufReader::new(server.stdout.take().unwrap())
        .read_line(&mut endpoint)
        .unwrap();
    let endpoint: reqwest::Url = endpoint.trim().parse().unwrap();
    assert_eq!(endpoint.host_str(), Some("127.0.0.1"));
    assert_eq!(endpoint.scheme(), "https");
    let cert =
        reqwest::Certificate::from_pem(&fs::read(temp.path().join("ca.pem")).unwrap()).unwrap();
    let mut context = mock_context(noop_assets());
    context.config_mut().plugins.0.insert(
        "updater".into(),
        json!({
            "pubkey": package.pubkey, "requireSignedVersion": true,
            "endpoints": [endpoint.as_str()]
        }),
    );
    let app = mock_builder()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(context)
        .unwrap();
    tauri::async_runtime::block_on(async {
        let untrusted = app
            .updater_builder()
            .no_proxy()
            .timeout(TIMEOUT)
            .build()
            .unwrap();
        assert!(matches!(untrusted.check().await, Err(Error::Reqwest(_))));
        let trusted = |path| {
            let cert = cert.clone();
            app.updater_builder()
                .no_proxy()
                .endpoints(vec![endpoint.join(path).unwrap()])
                .unwrap()
                .configure_client(move |client| {
                    client
                        .tls_certs_only([cert.clone()])
                        .redirect(reqwest::redirect::Policy::none())
                        .timeout(TIMEOUT)
                })
                .build()
                .unwrap()
        };
        let interrupted = trusted("/interrupted.json").check().await.unwrap().unwrap();
        assert!(matches!(
            interrupted.download(|_, _| {}, || {}).await,
            Err(Error::Reqwest(_))
        ));
        let invalid = trusted("/invalid-signature.json")
            .check()
            .await
            .unwrap()
            .unwrap();
        assert!(invalid.download(|_, _| {}, || {}).await.is_err());
        let trusted = trusted("/latest.json");
        let update = trusted.check().await.unwrap().unwrap();
        assert_eq!(update.version, VERSION);
        let mut received = 0;
        let bytes = update
            .download(|chunk, _| received += chunk, || {})
            .await
            .unwrap();
        assert_eq!(bytes, package.bytes);
        assert_eq!(received, bytes.len());
    });
    drop(stop);
    assert!(server.wait().unwrap().success());
    temp.close().unwrap();
}

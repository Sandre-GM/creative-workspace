fn main() {
    use std::{env, path::Path};
    use tauri_utils::{
        config::{parse, Config},
        platform::Target,
    };

    let target = env::var("TARGET").unwrap();
    let (mut config, _) = parse::read_from(Target::from_triple(&target), Path::new("."))
        .expect("Configuración Tauri inválida");
    if let Ok(overlay) = env::var("TAURI_CONFIG") {
        json_patch::merge(
            &mut config,
            &serde_json::from_str(&overlay).expect("TAURI_CONFIG inválida"),
        );
    }
    let config: Config = serde_json::from_value(config).expect("Configuración Tauri inválida");
    let expected = match (cfg!(feature = "distribution"), cfg!(feature = "laboratory")) {
        (true, true) => panic!("Las modalidades de distribución y laboratorio son incompatibles"),
        (true, false) => {
            assert!(
                !tauri_build::is_dev()
                    && env::var("PROFILE").unwrap() == "release"
                    && target == "x86_64-pc-windows-msvc",
                "La distribución exige release Windows x64 con frontend integrado"
            );
            "org.creativeworkspace.app"
        }
        (false, true) => "org.creativeworkspace.lab",
        (false, false) => "org.creativeworkspace.dev",
    };
    assert_eq!(
        config.identifier, expected,
        "Identificador incompatible con la modalidad Cargo"
    );
    assert!(
        config.app.app_directories_override.is_none()
            && config
                .app
                .windows
                .iter()
                .all(|w| w.data_directory.is_none()),
        "SQLite y WebView2 deben utilizar el directorio del identificador"
    );
    tauri_build::build()
}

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
    let acceptance = cfg!(feature = "update-acceptance");
    let stable = cfg!(feature = "stable-updater");
    assert_eq!(cfg!(feature = "updater-core"), acceptance || stable);
    if stable {
        assert_eq!(config.main_binary_name.as_deref(), Some("CreativeWorkspace"));
        assert_eq!(config.bundle.windows.nsis.as_ref().and_then(|nsis| nsis.template.as_deref()),
            Some(Path::new("windows/installer.nsi")));
        let key = std::fs::read_to_string("stable.pub").expect("Falta la clave pública aprobada");
        println!("cargo:rerun-if-changed=stable.pub");
        assert!(!key.trim().is_empty());
        assert_eq!(config.plugins.0.get("updater"), Some(&serde_json::json!({
            "pubkey": key.trim(),
            "endpoints": ["https://github.com/Sandre-GM/creative-workspace/releases/latest/download/latest.json"],
            "requireSignedVersion": true, "windows": {"installMode": "passive"}
        })), "Configuración estable inesperada");
    }
    assert!(!acceptance || (!cfg!(feature = "distribution") && !cfg!(feature = "laboratory")),
        "La aceptación del actualizador exige un perfil independiente");
    let expected = if acceptance {
        assert!(!tauri_build::is_dev() && env::var("PROFILE").unwrap() == "release"
            && target == "x86_64-pc-windows-msvc", "La aceptación exige release Windows x64 integrado");
        assert_eq!(config.main_binary_name.as_deref(), Some("CreativeWorkspace-Actualizacion-Prueba"));
        assert_eq!(config.bundle.windows.nsis.as_ref().and_then(|nsis| nsis.template.as_deref()),
            Some(Path::new("windows/installer.nsi")), "La aceptación exige la plantilla con destino fijo");
        "org.creativeworkspace.update-acceptance"
    } else { match (cfg!(feature = "distribution"), cfg!(feature = "laboratory")) {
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
    }};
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

# Instalación desde Git en Windows 11

Usa una copia de trabajo del repositorio. Desde PowerShell, sitúate en la carpeta que contiene `package.json`. La PoC 0.4.6 experimental se desarrolla en `dev/poc-0.4`.

## Herramientas

Instala Git, Node.js 24.3 o posterior con npm, Rust estable para MSVC, las herramientas de compilación C++ de Microsoft con Windows SDK y WebView2 Runtime. Comprueba que PowerShell reconozca `git --version`, `node --version`, `npm.cmd --version`, `rustc --version` y `cargo --version`. [Prerrequisitos de Tauri para Windows](https://v2.tauri.app/start/prerequisites/).

## Instalar y ejecutar

```powershell
npm.cmd ci
npm.cmd run tauri -- dev
```

El primer arranque descarga y compila las dependencias Rust. Vite sirve el frontend en el puerto local 1420. La ventana de Tauri proporciona la integración con SQLite y el Explorador. Para desarrollar el laboratorio, usa `npm.cmd run tauri -- dev --features laboratory`.

## Verificar y compilar

```powershell
npm.cmd test
npm.cmd run build
node tests/ui-smoke.cjs
node tests/ui-smoke.cjs --related
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
npm.cmd run tauri -- build --no-bundle
```

El ejecutable se genera en `src-tauri/target/release/creative-workspace.exe`. Para generar el paquete NSIS usa `npm.cmd run tauri -- build`. La prueba de junctions necesita que el entorno permita crear el enlace ficticio mediante `mklink /J`. Consulta los [casos de aceptación en Windows](validacion-windows.md).

La compilación operativa guarda su base en el subdirectorio `Operativo` de los datos locales. El laboratorio conserva la ubicación anterior y se compila con `npm.cmd run tauri -- build --no-bundle --features laboratory`. Para validar cualquiera de las compilaciones, usa `--config` con un identificador de prueba distinto de `org.creativeworkspace.poc` y usa únicamente carpetas y datos ficticios. La importación de una base anterior al entorno operativo queda pendiente de la estrategia de actualización.

La 0.4.6 abre la base existente del esquema 10. Desde versiones anteriores a ese esquema, el primer inicio permite migrar los datos locales o restaurar una copia previa. Consulta el procedimiento en el [README](../README.md).

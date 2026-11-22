# Instalación desde Git en Windows 11

Usa una copia de trabajo del repositorio. Desde PowerShell, sitúate en la carpeta que contiene `package.json`. Para reproducir la entrega exacta en una copia limpia, ejecuta `git switch --detach v0.2.0`. Para desarrollar la siguiente fase, usa `git switch dev/poc-0.3`.

## Herramientas

Instala Git, Node.js 24.3 o posterior con npm, Rust estable para MSVC, las herramientas de compilación C++ de Microsoft con Windows SDK y WebView2 Runtime. Comprueba que PowerShell reconozca `git --version`, `node --version`, `npm.cmd --version`, `rustc --version` y `cargo --version`. [Prerrequisitos de Tauri para Windows](https://v2.tauri.app/start/prerequisites/).

## Instalar y ejecutar

```powershell
npm.cmd ci
npm.cmd run tauri -- dev
```

El primer arranque descarga y compila las dependencias Rust. Vite sirve el frontend en el puerto local 1420. La ventana de Tauri proporciona la integración con SQLite y el Explorador.

## Verificar y compilar

```powershell
npm.cmd test
npm.cmd run build
node tests/ui-smoke.cjs
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
npm.cmd run tauri -- build --no-bundle
```

El ejecutable se genera en `src-tauri/target/release/creative-workspace.exe`. Para generar el paquete NSIS usa `npm.cmd run tauri -- build`. La prueba de junctions necesita que el entorno permita crear el enlace ficticio mediante `mklink /J`. Consulta los [casos de aceptación en Windows](validacion-windows.md).

Los datos del usuario residen en el directorio local de la aplicación, fuera de la copia de Git. El identificador `org.creativeworkspace.poc` permite abrir la base existente. Para probar una instalación o migración, usa los datos ficticios del laboratorio.

La primera ejecución de la 0.4.0 permite migrar los datos locales o restaurar una copia previa. Consulta el procedimiento en el [README](../README.md).

# Compilar, firmar y publicar Effic Work

## Preparar una revisión

Acordar versión y alcance con Mauricio. Revisar AGENTS.md, el contexto y el backlog. Preparar el cambio en la rama de trabajo y probar en Windows 11 x64 con una cuenta independiente o VM y datos ficticios. Verificar la migración y respaldos cuando proceda. Confirmar con Mauricio las comprobaciones manuales, la identidad visual y el resultado funcional antes de publicar.

Aprobar un SHA completo en main. Comprobar las reglas efectivas de la rama y el entorno firma-estable limitado a main. El workflow manual windows-stable.yml exige que la revisión coincida con el HEAD despachado y que la versión coincida con package.json. Usa permisos de lectura y un temporal exclusivo de ruta larga dentro de RUNNER_TEMP para npm y Rust. El artefacto de CI es una compilación sin firma. [Workflow estable](../.github/workflows/windows-stable.yml)

## Compilar y firmar

1. En una copia limpia del SHA aprobado con Node y Rust MSVC en las versiones fijadas en el workflow, ejecutar npm.cmd ci, npm.cmd test, cargo test --locked --manifest-path src-tauri/Cargo.toml y node scripts/stable-build.mjs. Inspeccionar la configuración estable, la clave pública, el NSIS, iconos, avisos, fuentes MPL y requisitos de WebView2.
2. Conservar el NSIS exacto fuera de Git. Registrar el SHA Git y el SHA-256 del NSIS en build.txt separados por un espacio. Preparar las notas en UTF-8 y registrar versiones de insumos. Validar el paquete en una cuenta de ensayo.
3. Mauricio firma en PowerShell 7 desde la copia limpia con scripts/prepare-stable.ps1, aportando Revision, Sha256, ArtifactDirectory, Notes y PrivateKey en su sesión local. El script solicita allí la contraseña y verifica la firma, el nombre y la versión. La clave privada y los respaldos quedan bajo su custodia. [Comando de referencia](hito-e-4-2-1-webview2.md#resultado-y-firma-personal)

## Publicar y aceptar

1. Tras autorización, crear la etiqueta estable sobre el SHA aprobado y preparar el borrador con el EXE, su .sig, latest.json, notas.md y SHA256SUMS.txt. Verificar que la firma lateral coincide con la del manifiesto y que los archivos y sus huellas corresponden al binario aprobado. El canal oficial apunta al manifiesto de la última Release estable.
2. Con autorización de Mauricio, publicar y verificar sin autenticación la etiqueta, la Release latest, el manifiesto HTTPS y la descarga de los cinco adjuntos. Recalcular las huellas y verificar con la clave pública la firma del instalador descargado. [Canal estable](https://github.com/Sandre-GM/creative-workspace/releases/latest/download/latest.json)
3. Mauricio comprueba Configuración en CW-Laboratorio. Para una actualización posterior partiendo de 0.6.0, verificar detección, descarga, firma, respaldo, instalación, inicio, datos y versión final. Registrar incidencias y aceptación en el contexto, el backlog y el informe de la versión. [Recuperación](hito-d-4-validacion-actualizaciones.md#recuperación)

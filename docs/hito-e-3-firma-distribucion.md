# Effic Work 0.6.0 · Firma y distribución

Mauricio aceptó E.2 tras instalarlo sobre el MVP 0.5.0 en su cuenta de pruebas de Windows. Se conservaron sus encargos y la aplicación funciona correctamente. El instalador privado ya evaluado conserva su SHA-256 y el servicio inactivo. Se preparó E.3 en `dev/poc-0.5`, sobre `e79d643a2aded8a11f2e25311cac8a1547b4d5e7` y cambios locales. Aún falta la revisión consolidada de la distribución oficial.

## Instalador y escritorio

Las cadenas de idioma de Tauri expanden PRODUCTNAME incluso en Already Installed. La plantilla separa el nombre técnico de la etiqueta visible Effic Work. Se mantienen el editor técnico, CreativeWorkspace.exe, org.creativeworkspace.app, las claves de registro y los directorios de instalación, SQLite v13 y WebView2.

En E.2 el acceso anterior se renombraba. En el ensayo su IconLocation era implícito, índice 0. El ejecutable ya contenía los seis tamaños nuevos. La caché asociada a la misma ruta es una explicación plausible. Falta observar el acceso original de la cuenta afectada para confirmar la causa.

NSIS instala una copia del ICO como EfficWork.ico. Comprueba el destino del acceso, usa IShellLink::SetIconLocation, guarda el enlace y solicita al Shell renovar solo ese elemento. También cubre la actualización interactiva cuando ya existe el enlace. En la cuenta de prueba revisar Propiedades, imagen y destino tras reinstalar. Los anclajes requieren comprobación visual aparte. [Notificación al Shell](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/nf-shlobj_core-shchangenotify)

## Paso personal de Mauricio

Usa una sesión interactiva local de PowerShell, sin transcripción, en la raíz de una copia revisada con el CLI fijado por package-lock.json. Cierra cualquier sesión que herede credenciales de firma. Genera una sola vez el par en una ubicación privada y cifrada fuera del proyecto. Escribe una contraseña única y larga en el diálogo del CLI y consérvala en el gestor de contraseñas. Evita pasarla como argumento.

```powershell
$vault = Join-Path $env:USERPROFILE '.tauri\effic-work'
New-Item -ItemType Directory -Path $vault -ErrorAction Stop
$key = Join-Path $vault 'updater.key'
node node_modules/@tauri-apps/cli/tauri.js signer generate -w $key
if ($LASTEXITCODE -ne 0) { throw 'Generación incompleta' }
Get-FileHash -Algorithm SHA256 -LiteralPath "$key.pub"
```

1. La privada protegida es `updater.key`. La contraseña permite descifrarla para firmar. Conserva la pareja original y copia ambos archivos en dos medios cifrados independientes bajo tu custodia. Guarda uno desconectado en otra ubicación. Comprueba cada copia por comparación local de huellas y ensaya la firma de una muestra desechable desde cada copia. Conserva la contraseña separada.
2. Solo `updater.key.pub` se incorpora como `src-tauri/stable.pub`. Tras verificar los respaldos, desde la misma sesión ejecuta `Copy-Item -LiteralPath "$key.pub" -Destination src-tauri/stable.pub -ErrorAction Stop` si ese destino está libre. Verifica su huella antes de aprobar el commit. Mantén privada y contraseña fuera del chat, Git, artefactos y Actions.
3. Si pierdes la privada o su contraseña y no puedes recuperarlas, las instalaciones que confían en esa pública necesitarán una reinstalación manual de confianza para cambiar de clave. Ante exposición, suspende firmas y revisa la distribución antes de rotar.

La firma Tauri es el archivo .sig que autentica el instalador y la versión publicada. Windows comprueba por separado Authenticode, pospuesto por el propietario. [Guía de Tauri](https://v2.tauri.app/plugin/updater/) · [Plugin fijado en 2.14.1](https://docs.rs/tauri-plugin-updater/2.14.1/tauri_plugin_updater/)

## Preparación y firma de una versión estable

1. Revisar la lista de consolidación, la pública y los lockfiles. Con autorización específica, consolidar, enviar y revisar el cambio hasta disponer de un SHA aprobado en main. Usar una copia limpia de ese SHA, Windows x64, Rust 1.100.0 MSVC, Node 26.8.1 y `npm.cmd ci`. El perfil privado ordinario continúa independiente. El perfil estable exige la pública y la configuración esperada durante la compilación.
2. Configurar en GitHub el entorno `firma-estable` limitado a main protegida, revisión obligatoria y bypass deshabilitado cuando el plan lo permita. Revisar quién puede modificar workflows, ejecutar Actions, aprobar despliegues y crear etiquetas. Mantener el token de lectura, revisar Actions permitidas y requerir aprobación de contribuciones externas. Si el plan impide las protecciones, mantener el proceso local. El archivo YAML por sí solo no configura protecciones. [Entornos y disponibilidad según plan](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
3. Con autorización, ejecutar manualmente [windows-stable.yml](../.github/workflows/windows-stable.yml) en main con el SHA completo y la versión 0.6.0. Descarga el artefacto en una carpeta nueva fuera del repositorio. Contrasta el SHA del commit y la huella SHA-256 del resumen del trabajo con el NSIS y build.txt. El workflow prepara el paquete sin acceso a la clave. La firma ocurre en el equipo protegido de Mauricio. [windows-preview.yml](../.github/workflows/windows-preview.yml) sigue separado y usa una clave efímera.
4. Alternativa local si el entorno protegido está pendiente. Ejecuta `npm.cmd test`, `cargo test --locked --manifest-path src-tauri/Cargo.toml` y `node scripts/stable-build.mjs` en la copia limpia. Recoge el NSIS con nombre técnico en `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. Crea build.txt en la carpeta de revisión con una línea que contenga el SHA Git completo, un espacio y la huella SHA-256 del NSIS. Conserva por separado la huella aprobada y las versiones de los insumos externos. Evergreen puede variar entre reconstrucciones.
5. Inspecciona el NSIS definitivo, avisos y fuentes MPL, verifica los recursos y ensaya la actualización en Windows aislado. Aprueba las notas basadas en las [novedades de E.2](hito-e-2-candidato-0.6.0.md#novedades-para-la-futura-publicación). Ejecuta en PowerShell 7 la firma únicamente tras revisar y autorizar ese binario.

```powershell
$key = Join-Path $env:USERPROFILE '.tauri\effic-work\updater.key'
$revision = Read-Host 'SHA completo de main aprobado'
$hash = Read-Host 'SHA-256 aprobado del instalador'
$folder = Read-Host 'Carpeta privada con NSIS y build.txt'
$notes = Read-Host 'Ruta de las notas aprobadas en UTF-8'
./scripts/prepare-stable.ps1 -Revision $revision -Sha256 $hash -ArtifactDirectory $folder -Notes $notes -PrivateKey $key
```

El script comprueba la revisión limpia, la pública y la huella, solicita la contraseña en modo protegido y la retira del entorno al terminar la firma. Verifica la firma sobre los bytes, el nombre original y la versión antes de generar el conjunto en una carpeta v0.6.0. Ante un fallo usa otra carpeta vacía con el artefacto revisado y conserva las evidencias del intento anterior.

6. Revisar `Creative-Workspace_0.6.0_x64-setup.exe`, su .sig, latest.json, notas.md y SHA256SUMS.txt. Verificar la descarga y las sumas en un borrador autorizado. La creación de etiqueta, publicación como estable y selección de Latest requieren autorización explícita. Mantener las preliminares fuera de Latest. La primera instalación sobre 0.5.0 o sobre E.2 de igual versión es manual.

## Canal y pruebas

El perfil estable consulta [latest.json](https://github.com/Sandre-GM/creative-workspace/releases/latest/download/latest.json) únicamente por acción manual. Exige HTTPS, versión posterior sin sufijos, activo de la misma versión y ruta de la publicación oficial. Admite redirecciones acotadas de GitHub y su dominio de activos. La configuración exige requireSignedVersion. El canal de aceptación conserva su CA temporal y loopback. Los errores de conexión, repositorio privado o publicación ausente permiten reintentar sin impedir el trabajo local. El servicio de producción espera verificación pública real desde una versión anterior firmada, con respaldo, instalación y reapertura.

- Pasaron 91 pruebas npm y 116 Rust, con 13 ignoradas por configuración. Las dos pruebas nativas de loopback rechazaron paquetes alterados, firmas y versiones inválidas. La primera ejecución reutilizó el binario de medición de E.2 con otra versión. Al recompilar la prueba original pasaron ambas. Usar destinos Cargo distintos para ensayos modificados.
- Compilaron la interfaz, el perfil de aceptación y la variante estable aislada con un marcador público sintético sin privada. El comando estable del proyecto se bloqueó al faltar la pública. Pasaron diez escenarios de actualización y seis de limpieza en Edge con IPC ficticio. La prueba de identidad detectó correctamente el identificador sustituido en la copia de ensayo. La suite de referencia se ejecutó sobre la configuración original.
- La instalación aislada usó la identidad exclusiva del ensayo E.2, sufijos en accesos, WebView2 preinstalado y paquetes de prueba. Se verificaron transición, reinstalación, instalación limpia y retirada. El escritorio apuntó a EfficWork.ico,0 y el archivo coincidió con el ICO de Tauri. La cabecera zlib compilada mostró Effic Work en mantenimiento, versiones y desinstalación. Se retiraron las instalaciones de prueba. Sin cambios de esquema ni acceso a la base operativa.
- Se revisaron sintaxis PowerShell, YAML y restricciones del workflow. Pendientes ejecución en Actions, firma personal, verificación del paquete definitivo y endpoint público. Persisten advertencias de Lucide, código de laboratorio sin uso y normalización de finales de línea. Se reutiliza la evidencia de [D.3](hito-d-3-integracion-actualizador.md), [D.4](hito-d-4-validacion-actualizaciones.md) y E.2 para recuperación y rendimiento.

## Bloqueos y decisiones de apertura

GitHub confirmó repositorio privado, main predeterminada sin protección declarada, permiso admin del propietario y cero ejecuciones visibles. Rulesets devolvió 403 por plan o visibilidad. El propietario debe revisar colaboradores y permisos efectivos, protecciones del entorno y ajustes de Actions desde Settings. La configuración local mantiene las credenciales fuera del runner.

Para abrir el repositorio conservando el historial se requiere resolver los derechos del icono histórico y la revisión de los adjuntos de [v0.5.0](https://github.com/Sandre-GM/creative-workspace/releases/tag/v0.5.0). El conector devolvió metadatos y huellas, 404 para las descargas de texto y carece de descarga binaria. Mauricio debe descargar en una VM privada los cuatro archivos, comparar sus huellas con las siguientes y cotejar el instalador con SHA256SUMS.txt. Revisar rutas, identidades y enlaces en los textos, extraer el NSIS sin instalarlo y revisar recursos, licencias y datos según [E.1](hito-e-1-preparacion-publica.md). Para el icono de 8e405ec aportar original, autor, fecha, origen y permiso escrito de redistribución del recurso y sus copias históricas.

| Adjunto | SHA-256 declarado por GitHub |
| --- | --- |
| Creative.Workspace_0.5.0_x64-setup.exe | c3535177d8d3be9529d880be1fd065eea9f0a97d9a19b55681069eaf72923ef3 |
| Guia-instalacion-y-recuperacion.md | c41e0cf8b3d51f60cfeedf833569eecb5c5395785919a10d943ed57ad55dbef1 |
| Notas-de-aceptacion.md | e6aed3ce6921a0af501969f6a1ecd6023dd544c6507db672e1253f1ba2a91812 |
| SHA256SUMS.txt | bef0271c2eb8e6abeb2793fde23ceff9b07f89ffd140a4b88f55bd453d1e5412 |

Para la distribución faltan la revisión aprobada de `main`, las condiciones del redistribuible definitivo, la inspección y firma del paquete y la verificación del canal real. La renovación de anclajes, la prueba en hardware de poca memoria y la desconexión de volumen son comprobaciones complementarias. Authenticode queda pospuesto. La ejecución de Actions es opcional si se adopta la preparación local. [Avisos y fuentes](avisos-distribucion.md)

## Consolidación E.3.1

El 28 de diciembre de 2026, Mauricio autorizó la publicación de D y E exclusivamente en la rama privada `dev/poc-0.5`. Su aceptación de 0.6.0 tras migrar desde 0.5.0 en la cuenta de pruebas queda registrada arriba. La consolidación incluye los textos de mantenimiento de NSIS y el icono explícito del acceso de escritorio.

Mauricio generó el par e incorporó la clave pública en `src-tauri/stable.pub`. Se verificaron su formato público Tauri Ed25519, la configuración estable, la coherencia de la versión 0.6.0 y SQLite v13. La revisión de secretos se limitó a los archivos del repositorio y a los candidatos al commit. La custodia y los respaldos privados quedan a cargo de Mauricio.

Pasaron las cuatro comprobaciones focalizadas de manifiesto, identidad y workflow de Node, el análisis sintáctico de PowerShell y YAML y `cargo check --locked` del perfil estable release para Windows x64 con la clave pública y los avisos generados. Se reutilizó la evidencia de firma y de instalación de E.3.

La preparación del instalador definitivo y su firma local requieren autorización para E.4. El flujo usa un SHA aprobado y una huella cotejada antes de que Mauricio firme. Siguen pendientes los adjuntos históricos, los derechos del icono anterior, la revisión de redistribución y la comprobación mediante el endpoint oficial.

## Archivos para consolidación

La lista reúne los cambios de D a E.3.1 y la clave pública aportada. La edición de `src/JobRequest.tsx` queda fuera de la consolidación.

~~~text
.github/workflows/windows-preview.yml
.github/workflows/windows-stable.yml
PROJECT_CONTEXT.md
README.md
assets/branding/app-icon.png.png
assets/branding/logo-horizontal.svg
assets/branding/symbol.svg
assets/branding/vertical_logo.svg
docs/arquitectura.md
docs/avisos-distribucion.md
docs/backlog.md
docs/hito-d-1-actualizaciones.md
docs/hito-d-2-configuracion.md
docs/hito-d-3-integracion-actualizador.md
docs/hito-d-4-validacion-actualizaciones.md
docs/hito-e-1-2-identidad-visual.md
docs/hito-e-1-preparacion-publica.md
docs/hito-e-2-candidato-0.6.0.md
docs/hito-e-3-firma-distribucion.md
docs/instalacion.md
index.html
package-lock.json
package.json
scripts/distribution-notices.mjs
scripts/prepare-stable.ps1
scripts/release-manifest.mjs
scripts/stable-build.mjs
scripts/update-acceptance.mjs
scripts/update-recovery.mjs
src-tauri/Cargo.lock
src-tauri/Cargo.toml
src-tauri/app.conf.json
src-tauri/build.rs
src-tauri/icons/icon.ico
src-tauri/icons/icon.png
src-tauri/lab.conf.json
src-tauri/src/admin.rs
src-tauri/src/cleanup.rs
src-tauri/src/delivery.rs
src-tauri/src/inventory.rs
src-tauri/src/main.rs
src-tauri/src/memberships.rs
src-tauri/src/recovery.rs
src-tauri/src/scopes.rs
src-tauri/src/tests_distribution.rs
src-tauri/src/update_guard.rs
src-tauri/src/updates.rs
src-tauri/src/upgrade.rs
src-tauri/stable.pub
src-tauri/tauri.conf.json
src-tauri/update-acceptance.conf.json
src-tauri/windows/installer.nsi
src/BrandLogo.tsx
src/CleanupReview.tsx
src/Settings.tsx
src/Startup.tsx
src/main.tsx
src/vite-env.d.ts
tests/settings.cjs
tests/ui-smoke.cjs
tests/update-release.test.mjs
tests/updater-lab/Cargo.lock
tests/updater-lab/Cargo.toml
tests/updater-lab/tests/test.nsi
tests/updater-lab/tests/update.rs
~~~

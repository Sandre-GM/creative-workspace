# Effic Work para Windows 11 x64

## Instalar Effic Work 0.6.0

Descarga el NSIS estable en GitHub y compara el SHA-256 con SHA256SUMS.txt. Instálalo con la cuenta de Windows que lo utilizará. El nombre visible en Inicio es **Effic Work**. [Release 0.6.0](https://github.com/Sandre-GM/creative-workspace/releases/tag/v0.6.0)

Se requiere Windows 11 x64 y Microsoft Edge WebView2 Runtime Evergreen. Si falta, el asistente se detiene antes de cambiar la instalación. En modo silencioso devuelve el código 3. Instala el runtime desde Microsoft y vuelve a ejecutar el asistente. Los avisos de terceros se instalan en el directorio licenses. [WebView2 Evergreen](https://developer.microsoft.com/microsoft-edge/webview2/) · [Avisos](avisos-distribucion.md)

Para una transición desde 0.5.0, sigue la [guía del propietario](#guía-del-propietario-para-pasar-de-050-a-060). Si necesitas ensayar una migración o una recuperación, usa una cuenta independiente o VM con datos ficticios.

## Ubicaciones por usuario

Si un lanzador define `WEBVIEW2_USER_DATA_FOLDER`, la aplicación termina con código 3 antes de abrir WebView2 o SQLite. Iníciala desde una sesión sin esa redirección para que use el perfil de su identificador.

Las rutas de esta tabla son relativas a `%LOCALAPPDATA%`. WebView2 crea `EBWebView` dentro de cada directorio de datos. La raíz de materiales es la que se eligió para cada cliente.

| Uso | Identificador y directorio de datos | Base administrativa dentro de ese directorio |
| --- | --- | --- |
| MVP histórico | `org.creativeworkspace.app` | `Operativo\workspace-v12.sqlite3` |
| Estable 0.6.0 | `org.creativeworkspace.app` | `Operativo\workspace-v13.sqlite3` |
| Desarrollo, incluido F5 o Cargo sin opciones | `org.creativeworkspace.dev` | `Operativo\workspace-v13.sqlite3` |
| Laboratorio | `org.creativeworkspace.lab` | `workspace-v13.sqlite3` |
| PoC histórica | `org.creativeworkspace.poc` | Ubicación propia de la versión histórica |

El ejecutable instalado está en %LOCALAPPDATA%\Programs\org.creativeworkspace.app\CreativeWorkspace.exe. En Inicio y en Aplicaciones instaladas, 0.6.0 aparece como **Effic Work**. La entrada del MVP histórico se llamaba **Creative Workspace (MVP)**. La instalación es por usuario.

## Actualización y recuperación

1. Cierra Creative Workspace. Con una herramienta SQLite compatible, crea una instantánea administrativa en un archivo **nuevo**, fuera del directorio de instalación y de las raíces creativas. El siguiente ejemplo usa el CLI `sqlite3`; el directorio de destino debe existir. Conserva juntos la versión del instalador compatible, su SHA-256 y la huella de la instantánea.

   ```powershell
   $base = Join-Path $env:LOCALAPPDATA 'org.creativeworkspace.app\Operativo\workspace-v12.sqlite3'
   $snap = Join-Path $env:USERPROFILE ('Documents\cw-' + [guid]::NewGuid() + '.sqlite3')
   $sqlPath = $snap.Replace("'", "''")
   sqlite3 -bail -readonly $base "VACUUM INTO '$sqlPath';"
   if ($LASTEXITCODE) { throw 'Falló la instantánea' }
   sqlite3 -bail -readonly $snap 'PRAGMA user_version; PRAGMA integrity_check; PRAGMA foreign_key_check;'
   Get-FileHash -Algorithm SHA256 -LiteralPath $snap
   ```

   Para este MVP la salida esperada es `12`, `ok` y cero filas de claves foráneas. Ante cualquier otro resultado, conserva el origen e investiga antes de actualizar. `VACUUM INTO` lee una transacción consistente, incluidas las transacciones confirmadas que aún residen en el WAL. Copiar solo el archivo principal mientras existe un WAL puede perder esos registros.

2. Ejecuta el instalador nuevo desde la misma cuenta. Abre Inicio y coteja cliente, encargo, vínculo de carpeta y un archivo de muestra. Las actualizaciones del mismo identificador recuperan la base existente. La instalación inicial del MVP no importa bases de la PoC.
3. El ejemplo de respaldo y restauración anterior usa v12. Para la instalación 0.6.0 usa el archivo v13 del mismo perfil y un binario compatible. Si hay un traspaso pendiente del actualizador, sigue el [procedimiento de D.4](hito-d-4-validacion-actualizaciones.md#recuperación). Si falla la actualización manual del MVP, cierra todas las instancias. Conserva la instalación fallida y su evidencia si ingeniería necesita inspeccionarlas. Desinstala la aplicación desde Configuración y reinstala el instalador anterior cuya compatibilidad con el esquema esté comprobada. Prueba primero con la base existente. Para recuperar un esquema 12 utiliza una versión que admita ese esquema.
4. Si hace falta restaurar, comprueba el SHA-256, la integridad y las claves foráneas de la instantánea. Con todos los procesos cerrados, renombra el directorio **Operativo** a un nombre de resguardo único dentro del mismo directorio de datos. Así se conservan juntos el archivo principal, `-wal`, `-shm` y cualquier diario. Crea **Operativo** vacío y copia allí la instantánea validada como `workspace-v12.sqlite3`. No mezcles diarios de la base retirada con la copia restaurada. Abre la aplicación y verifica IDs y rutas. Conserva el resguardo hasta confirmar el resultado. Restaurar vuelve los registros al momento de la instantánea.

## SQLite v13 en el código del Hito B

El candidato 0.6.0 incorpora este mecanismo de migración en el perfil operativo.

Effic Work 0.6.0 activa `workspace-v13.sqlite3` dentro del mismo directorio de datos de cada modalidad. Al encontrar `workspace-v12.sqlite3` en ese perfil, crea un respaldo coherente, valida el origen y migra una copia temporal en transacción. Verifica integridad, relaciones y conservación del contenido antes de activar el destino. El origen v12 permanece disponible para volver al binario compatible. Si la migración falla, el espacio queda sin montar y el origen se conserva.

Cierra las instancias anteriores antes de abrir una compilación con el esquema nuevo. Las copias v12 y v13 tienen historias independientes después de la migración. Respalda la base activa del binario utilizado y verifica `user_version`, `integrity_check` y `foreign_key_check` como en el procedimiento anterior. Para restaurar en el mismo perfil, prepara un directorio de datos limpio y usa el nombre correspondiente al esquema. Una restauración v12 vuelve al momento de esa instantánea, incluidas las decisiones administrativas. [Validación con datos ficticios](hito-b-limpieza.md#validación-manual-en-desarrollo)

## Desinstalar y reinstalar

Usa **Configuración → Aplicaciones instaladas → Effic Work → Desinstalar**. El desinstalador retira los archivos del programa, sus accesos y sus claves de instalación. Conserva SQLite, el perfil WebView2 y las raíces creativas, también en modo silencioso. La misma cuenta recupera los registros al reinstalar. La instantánea administrativa no incluye los archivos creativos.

## Construir desde el código

En `dev/poc-0.5`, usa Node 24.3 o posterior, npm, Rust estable MSVC, las herramientas C++ de Microsoft con Windows SDK y WebView2. Desde la raíz:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
node tests/ui-smoke.cjs
node tests/ui-smoke.cjs --supervised
node tests/ui-smoke.cjs --cleanup
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm.cmd run tauri -- dev
```

| Comando | Resultado |
| --- | --- |
| `npm.cmd run build:app` | Distribución release x64 y NSIS en `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/` |
| `npm.cmd run build:lab` | `CreativeWorkspace-Laboratorio.exe` en `src-tauri/target/x86_64-pc-windows-msvc/release/` |
| `npm.cmd run dev:lab` | Desarrollo interactivo del laboratorio ficticio |
| `npm.cmd run tauri -- build` | Ejecutable de desarrollo con frontend integrado |

Los comandos de distribución y laboratorio llaman al CLI local y pasan `--locked` a Cargo. La primera construcción del instalador necesita acceso a los servidores de Tauri y Microsoft. Conserva el instalador exacto y las huellas de sus entradas externas para inspección. [Prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/) · [Casos históricos de Windows](validacion-windows.md).

El actualizador integrado se prueba con un perfil Windows separado y un servicio HTTPS de loopback. Los paquetes de aceptación usan versiones y claves de prueba. [Preparación y recorrido de aceptación](hito-d-3-integracion-actualizador.md#aceptación-manual)

## Guía del propietario para pasar de 0.5.0 a 0.6.0

1. Descarga el instalador estable de la release pública. El paso desde 0.5.0 requiere una primera instalación manual. Los paquetes de prueba 90 y 91 pertenecen a otros perfiles.
2. Termina el trabajo pendiente, cierra la aplicación y sigue el [respaldo de v12](#actualización-y-recuperación). Conserva la instantánea verificada y el instalador anterior.
3. Comprueba la procedencia, la versión y la huella publicada del NSIS x64. Ejecútalo con la misma cuenta de Windows y conserva el perfil existente.
4. Abre la aplicación desde Inicio. Verifica versión, clientes, encargos, scopes, entregas y decisiones de limpieza. La migración prepara v13 y conserva v12. Evita alternar versiones porque los cambios posteriores quedan en bases independientes.
5. Para consultar el canal público, usa **Configuración → Buscar actualizaciones**. Confirma la instalación después de ver el respaldo verificado. Ante un fallo, conserva los datos y consulta [Recuperación](hito-d-4-validacion-actualizaciones.md#recuperación).

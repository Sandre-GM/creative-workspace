# Effic Work para Windows 11 x64

## Versión estable de ensayo 0.6.0

Antes de distribuir o instalar, revisa los [términos y avisos](avisos-distribucion.md). Effic Work incluye WebView2 Evergreen con Microsoft Defender SmartScreen, que recopila información del usuario y la envía a Microsoft. Consulta la [declaración de privacidad](https://aka.ms/privacy) y la [descripción de SmartScreen](https://learn.microsoft.com/en-us/microsoft-edge/privacy-whitepaper#smartscreen). El runtime puede actualizarse por separado.

Tras la firma personal, sigue el [ensayo de E.4.2](hito-e-4-2-distribucion-definitiva.md). Contrasta el instalador final con la huella aprobada de main y con SHA256SUMS.txt. La huella que sigue en E.2 corresponde exclusivamente al candidato anterior.

## Candidato privado 0.6.0

Mauricio aceptó la instalación sobre el MVP en su cuenta de prueba. El NSIS E.2 y la futura distribución oficial comparten versión. Para recibir el canal firmado habrá que instalar manualmente la compilación definitiva una vez autorizada. La comparación de versiones solo ofrece versiones posteriores. El paquete E.2 conserva su huella histórica.

Para preparar la distribución estable consulta [Firma y distribución](hito-e-3-firma-distribucion.md). El comando habitual de distribución privada sigue generando un paquete sin canal. El instalador siguiente asigna al acceso de escritorio el icono EfficWork.ico de la carpeta del programa, índice 0. Si persiste la imagen anterior, comprueba el destino y el icono en Propiedades antes de informar del resultado.

Usa una VM de Windows 11 o una cuenta de ensayo independiente con datos ficticios. El candidato comparte el destino y el identificador operativo con el MVP. Reserva la cuenta habitual para la instalación aceptada. Contrasta `Get-FileHash -Algorithm SHA256 -LiteralPath '.\Creative Workspace_0.6.0_x64-setup.exe'` con el [informe E.2](hito-e-2-candidato-0.6.0.md).

Para probar la transición, parte del MVP en la cuenta de ensayo, cierra la aplicación y crea una instantánea v12 según el procedimiento de abajo. Ejecuta directamente el NSIS por usuario, abre **Effic Work** desde Inicio y comprueba en **Configuración** la versión 0.6.0, el entorno operativo y SQLite 13. Revisa accesos, datos y preferencias tras reiniciar. El instalador privado carece de firma de producción y el canal de actualización está inactivo.

Para recuperar el ensayo, conserva ambos archivos y diarios con la aplicación cerrada. Comprueba la copia en un directorio vacío antes de reactivar el perfil. Usa 0.6.0 con `workspace-v13.sqlite3` o el MVP con `workspace-v12.sqlite3`. Si existe un comprobante de actualización pendiente, sigue [D.4](hito-d-4-validacion-actualizaciones.md#recuperación). Al desinstalar 0.6.0 el nombre visible es **Effic Work**.

## Instalar y abrir

Las instrucciones siguientes describen el MVP publicado 0.5.0.

El MVP se distribuye para evaluación privada mediante NSIS por usuario. En la cuenta destinada a evaluación, compara el resultado de `Get-FileHash -Algorithm SHA256` con la huella que acompaña al candidato. Abre el instalador y, al terminar, selecciona **Creative Workspace (MVP)** en Inicio. El primer arranque ofrece **Empezar** y muestra la lista de clientes vacía. Al crear el primer cliente, elige una carpeta de trabajo vacía en un disco local fijo.

El paquete incluye WebView2 Evergreen apropiado para x64, IBM Plex Sans y los avisos en `licenses` junto al ejecutable. El instalador comprueba si el runtime está presente antes de ejecutar el redistribuible offline. La versión de Evergreen incluida puede variar entre construcciones. [Distribución oficial de WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution).

La aplicación y el candidato NSIS se entregan sin firma. Windows puede mostrar «Editor desconocido» y SmartScreen, Smart App Control o las políticas de la organización pueden bloquear la ejecución. Si ocurre, conserva las protecciones y comunica el bloqueo a ingeniería. [SmartScreen](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation) · [Smart App Control](https://learn.microsoft.com/windows/apps/develop/smart-app-control/overview).

## Ubicaciones por usuario

Si un lanzador define `WEBVIEW2_USER_DATA_FOLDER`, la aplicación termina con código 3 antes de abrir WebView2 o SQLite. Iníciala desde una sesión sin esa redirección para que use el perfil de su identificador.

Las rutas de esta tabla son relativas a `%LOCALAPPDATA%`. WebView2 crea `EBWebView` dentro de cada directorio de datos. La raíz de materiales es la que se eligió para cada cliente.

| Uso | Identificador y directorio de datos | Base administrativa dentro de ese directorio |
| --- | --- | --- |
| MVP instalado | `org.creativeworkspace.app` | `Operativo\workspace-v12.sqlite3` |
| Desarrollo, incluido F5 o Cargo sin opciones | `org.creativeworkspace.dev` | `Operativo\workspace-v12.sqlite3` |
| Laboratorio | `org.creativeworkspace.lab` | `workspace-v12.sqlite3` |
| PoC histórica | `org.creativeworkspace.poc` | Ubicación propia de la versión histórica |

El ejecutable instalado está en `%LOCALAPPDATA%\Programs\org.creativeworkspace.app\CreativeWorkspace.exe`. El acceso de Inicio y el opcional del escritorio llevan el sufijo **(MVP)**. En **Configuración → Aplicaciones → Aplicaciones instaladas**, la entrada es **Creative Workspace (MVP)**. Su clave por usuario es `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\org.creativeworkspace.app`.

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
3. Estas instrucciones para volver a una versión anterior se limitan al MVP con esquema compatible. Si hay un traspaso pendiente del actualizador, sigue el [procedimiento de D.4](hito-d-4-validacion-actualizaciones.md#recuperación). Si falla la actualización manual del MVP, cierra todas las instancias. Conserva la instalación fallida y su evidencia si ingeniería necesita inspeccionarlas. Desinstala la aplicación desde Configuración y reinstala el instalador anterior cuya compatibilidad con el esquema esté comprobada. Prueba primero con la base existente. Para recuperar un esquema 12 utiliza una versión que admita ese esquema.
4. Si hace falta restaurar, comprueba el SHA-256, la integridad y las claves foráneas de la instantánea. Con todos los procesos cerrados, renombra el directorio **Operativo** a un nombre de resguardo único dentro del mismo directorio de datos. Así se conservan juntos el archivo principal, `-wal`, `-shm` y cualquier diario. Crea **Operativo** vacío y copia allí la instantánea validada como `workspace-v12.sqlite3`. No mezcles diarios de la base retirada con la copia restaurada. Abre la aplicación y verifica IDs y rutas. Conserva el resguardo hasta confirmar el resultado. Restaurar vuelve los registros al momento de la instantánea.

## SQLite v13 en el código del Hito B

El candidato 0.6.0 incorpora este mecanismo de migración en el perfil operativo.

Esta sección corresponde al código de desarrollo. Las rutas y comandos anteriores describen el MVP 0.5.0 publicado con SQLite v12. En el Hito B, la aplicación activa `workspace-v13.sqlite3` dentro del mismo directorio de datos de cada modalidad. Al encontrar `workspace-v12.sqlite3` en ese perfil, crea un respaldo coherente, valida el origen y migra una copia temporal en transacción. Verifica integridad, relaciones y conservación del contenido antes de activar el destino. El origen v12 permanece disponible para volver al binario compatible. Si la migración falla, el espacio queda sin montar y el origen se conserva.

Cierra las instancias anteriores antes de abrir una compilación con el esquema nuevo. Las copias v12 y v13 tienen historias independientes después de la migración. Respalda la base activa del binario utilizado y verifica `user_version`, `integrity_check` y `foreign_key_check` como en el procedimiento anterior. Para restaurar en el mismo perfil, prepara un directorio de datos limpio y usa el nombre correspondiente al esquema. Una restauración v12 vuelve al momento de esa instantánea, incluidas las decisiones administrativas. [Validación con datos ficticios](hito-b-limpieza.md#validación-manual-en-desarrollo)

## Desinstalar y reinstalar

Usa **Configuración → Aplicaciones instaladas → Creative Workspace (MVP) → Desinstalar**. El desinstalador retira los archivos del programa, sus accesos y sus claves de instalación. Conserva SQLite, el perfil WebView2 y las raíces creativas, también en modo silencioso. La misma cuenta recupera los registros al reinstalar. La instantánea administrativa no incluye los archivos creativos.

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

## Guía del propietario para pasar de 0.5.0 a la futura versión

1. Espera al instalador estable autorizado. 0.5.0 requiere una primera instalación manual. Los paquetes de prueba 90 y 91 pertenecen a otros perfiles.
2. Termina el trabajo pendiente, cierra la aplicación y sigue el [respaldo de v12](#actualización-y-recuperación). Conserva la instantánea verificada y el instalador anterior.
3. Comprueba la procedencia, la versión y la huella publicada del NSIS x64. Ejecútalo con la misma cuenta de Windows y conserva el perfil existente.
4. Abre la aplicación desde Inicio. Verifica versión, clientes, encargos, scopes, entregas y decisiones de limpieza. La migración prepara v13 y conserva v12. Evita alternar versiones porque los cambios posteriores quedan en bases independientes.
5. Cuando el canal esté habilitado, usa **Configuración → Buscar actualizaciones**. Confirma la instalación después de ver el respaldo verificado. Ante un fallo, conserva los datos y consulta [Recuperación](hito-d-4-validacion-actualizaciones.md#recuperación).

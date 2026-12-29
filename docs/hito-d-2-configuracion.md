# Hito D.2 · Configuración global y prototipo del actualizador

15 de diciembre de 2026. CW-007 sigue pendiente hasta integrar y aceptar el mecanismo real de actualización. La versión comercial permanece en 0.5.0. El repositorio sigue privado, con la revisión de privacidad, licencias y adjuntos pendiente antes de autorizar su publicación. [Diseño y revisión D.1](hito-d-1-actualizaciones.md) · [Backlog](backlog.md)

## Configuración en la aplicación

- **Navegación.** Configuración aparece debajo de Nuevo espacio y encima de la versión. Usa el icono de ajustes de Lucide, título y estado activo. Se habilita al terminar la inicialización, incluso con cero clientes. Al abrirla se enfoca el título. Al regresar se conserva el cliente y módulo previos o se enfoca el formulario de alta si estaba abierto. El espacio visitado conserva su estado en el portal existente. La barra de inventario y los avisos toast siguen disponibles. [Navegación](../src/main.tsx)
- **Actualizaciones.** Versión efectiva del binario y estado de servicio no disponible. «Buscar actualizaciones» queda deshabilitado. El panel reutilizable representa búsqueda, versión al día, nueva versión y notas, descarga con bytes y porcentaje cuando existe total, verificación, instalación y error con reintento. Los estados futuros se ejercitan con datos ficticios en pruebas de interfaz, fuera del código de arranque. [Panel](../src/Settings.tsx)
- **Datos y respaldo.** El comando Rust `settings_info` exige el perfil inicializado, retorna la versión de Tauri, el esquema validado y el directorio administrativo de ese perfil. Identifica Operativo, Desarrollo o Laboratorio. La consulta se ejecuta al abrir la pantalla y usa el estado en memoria. La interfaz muestra la carpeta y el procedimiento existente, con referencia a recuperación durante la inicialización del laboratorio. La pantalla prescinde de comandos de apertura, copia, restauración o exportación. [Comando Rust](../src-tauri/src/main.rs) · [Respaldo y recuperación](instalacion.md#actualización-y-recuperación)
- **Acerca de.** Identidad White & Gold e IBM Plex Sans, versión, etapa de evaluación privada, autoría según `LICENSE`, licencia MIT y dirección del repositorio oficial privado. [Licencia](../LICENSE)

El único IPC nuevo de la aplicación es la consulta de metadatos. No agrega capacidades Tauri, consultas a SQLite, recorridos de almacenamiento ni red al arranque. El esquema sigue en v13 para el código de esta rama. Las bases anteriores conservan el flujo de migración existente. Los perfiles e identificadores desplegados se conservan.

## Prototipo nativo aislado

`tests/updater-lab` es un crate de pruebas independiente para Windows x64 MSVC. Fija Tauri 2.12.7 y `tauri-plugin-updater` 2.14.1. Su nuevo `Cargo.lock` reproduce las dependencias del ensayo. Los lockfiles de npm y de la aplicación Rust quedan intactos. El plugin se inicializa mediante su API Rust en un contexto MockRuntime con identificador `org.creativeworkspace.updater-test`, sin ventanas, WebView2, SQLite, comandos IPC o rutas productivas. El plugin oficial realiza las peticiones HTTP y la verificación criptográfica con `requireSignedVersion`. [Ensayo Rust](../tests/updater-lab/tests/update.rs) · [Tauri Updater](https://v2.tauri.app/plugin/updater/) · [Firma y versión](https://docs.rs/tauri-plugin-updater/2.14.1/tauri_plugin_updater/struct.Config.html)

| Caso | Evidencia obtenida |
|---|---|
| Inicialización y versión | Plugin registrado. Sin endpoint configurado devuelve `EmptyEndpoints`. Un manifiesto para la versión instalada de prueba `0.1.0` no ofrece actualización. |
| Manifiesto y descarga | Aceptó `0.1.1` para `windows-x86_64`, leyó las notas y descargó 39 450 bytes del instalador ficticio NSIS. Los callbacks del plugin notificaron bytes y total HTTP. El resultado coincidió byte por byte con la muestra local. |
| Firma y versión firmada | La firma generada con el CLI bloqueado se verificó. Alterar un byte produjo `Minisign`. Anunciar `0.1.2` para el paquete firmado como `0.1.1` produjo `SignedVersionMismatch`. |
| Fallos | El manifiesto inválido produjo `Serialization`. Un corte de la conexión TCP local produjo un error de transporte recuperable. |

El servidor solo escucha en `127.0.0.1` con puertos efímeros. HTTP sin TLS se permite únicamente en este ensayo fijo de loopback. La muestra NSIS se compila para el flujo `windows-x86_64` con `RequestExecutionLevel user` y un destino temporal propio. El script aborta al ejecutarse y carece de acciones sobre el sistema. El ensayo verifica la descarga del paquete, no el reemplazo ni el reinicio de la aplicación. Quedan pendientes HTTPS, redirecciones, el endpoint real de Releases, pérdida de red fuera de loopback y una actualización y recuperación con un instalador funcional en Windows. [NSIS de prueba](../tests/updater-lab/tests/test.nsi) · [Instaladores Tauri](https://v2.tauri.app/distribute/windows-installer/)

### Repetir el ensayo

Desde la raíz con dependencias npm instaladas, coloca NSIS 3.13 en `src-tauri/target/cw-d2-tools/nsis-3.13/`. El CLI Tauri 2.12.6 publica el origen del ZIP y su SHA-1 `DB14F8AF2EA346B786C6AE19343F61AAF5E09B8E`. Verifica esa huella antes de extraerlo en el directorio de herramientas. [Fuente de Tauri](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.6/crates/tauri-bundler/src/bundle/windows/nsis/mod.rs)

```powershell
cargo fetch --locked --manifest-path tests/updater-lab/Cargo.toml --target x86_64-pc-windows-msvc
cargo test --locked --offline --target x86_64-pc-windows-msvc --manifest-path tests/updater-lab/Cargo.toml -- --nocapture
```

Cada ejecución crea su propio `TempDir` con prefijo `cw-updater-test-`. Ahí ejecuta el firmante del CLI con una clave desechable, genera la muestra NSIS y su `.sig` y descarta el directorio al terminar. El proceso hijo del firmante excluye del entorno las variables de firma heredadas. Si una interrupción abrupta deja un directorio, comprueba que sea el temporal exacto de esa ejecución, bajo `%TEMP%`, con el prefijo esperado y sin puntos de reanálisis, y retira solo ese directorio con los procesos cerrados. Las claves y archivos del ensayo quedan excluidos de Git y de cualquier publicación.

## Pruebas y aceptación visual

- `npm.cmd test` · 85 aprobadas. `npm.cmd run build` · compilación TypeScript y Vite aprobada, con avisos existentes de Lucide.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` · 114 aprobadas, 13 ignoradas por la suite. Incluye conservación de bases anteriores y casos de rutas en temporales, entre ellos el rechazo de junctions.
- `node tests/ui-smoke.cjs --settings` · diez combinaciones de Edge con IPC ficticio, desde QHD y Full HD hasta ventanas reducidas. Cubre alta sin clientes, cambios de cliente, regreso a Archivos y Encargos, foco, reintento de metadatos, servicio no disponible, progreso determinado e indeterminado y los estados futuros del panel. Edge necesitó ejecución fuera del sandbox por un fallo del proceso GPU. El perfil de navegador siguió siendo temporal. [Escenario de interfaz](../tests/settings.cjs)
- Recorridos compilados general, `--storage-scan`, `--supervised` y `--cleanup` · 24 combinaciones aprobadas de Edge con perfiles temporales e IPC ficticio.
- Prototipo en Windows x64 · un ensayo nativo aprobado. El contexto de Tauri es de prueba, mientras HTTP, compilación de NSIS, firma y verificación son reales. No se ejecutó el instalador de muestra.

El propietario revisó y aceptó visualmente la pantalla de Configuración de D.2.

## D.2.1 · Ajuste visual

Nuevo espacio y Configuración ocupan todo el ancho del contenedor y comparten la altura compacta del Design System. El icono y el texto se centran como conjunto con la separación del componente de botón. Nuevo espacio conserva el borde y la forma de cápsula. Configuración conserva sus estados normal, hover y activo. El recorrido `--settings` comprueba ancho, altura y centrado en distintos tamaños de ventana.

La ruta administrativa llega a la pantalla desde `settings_info`. Rust toma el directorio padre de la base activa, ubicada a partir de `app_local_data_dir()` para el identificador efectivo. La interfaz muestra ese valor sin rutas de usuario codificadas. [Navegación](../src/main.tsx) · [Origen de la ruta](../src-tauri/src/main.rs)

## D.3 · Integración y seguridad

Conectar el panel a comandos Rust propios en un perfil de aceptación aislado, con endpoint HTTPS y paquete de prueba firmado. Correlacionar las operaciones por ID con confirmación de instalación y revalidación de paquete y versión. Reservar el perfil mientras se comprueban análisis, evidencias, limpieza, escrituras, migraciones y otras instancias. Crear y verificar un respaldo SQLite con WAL activo antes de entregar control a NSIS. Probar el cierre, la instalación por usuario y la recuperación tras fallos sobre datos ficticios. La puesta en producción y las decisiones de apertura del repositorio requieren sus propias aprobaciones. [Arquitectura D.1](hito-d-1-actualizaciones.md#arquitectura-recomendada)

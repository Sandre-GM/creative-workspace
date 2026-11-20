# Creative Workspace · PoC 0.1

Aplicación local para Windows 11 que organiza clientes ficticios y encargos en SQLite y NTFS. La interfaz está en español. La PoC permite seleccionar una raíz por cliente, preparar y reutilizar carpetas del día, abrir Explorer y medir el tamaño lógico en segundo plano.

## Inicio rápido

Instala Node.js 24 LTS (24.3 o posterior), npm, Rust estable para el host MSVC, Microsoft C++ Build Tools con **Desarrollo para el escritorio con C++** y Windows SDK. Se requiere Microsoft Edge WebView2 Runtime. Consulta los [prerrequisitos oficiales de Tauri](https://v2.tauri.app/start/prerequisites/).

Desde PowerShell, en la carpeta que contiene package.json:

~~~powershell
npm.cmd install
npm.cmd test
npm.cmd run build
cargo test --manifest-path src-tauri/Cargo.toml
npm.cmd run tauri -- dev
~~~

Para generar el instalador:

~~~powershell
npm.cmd run tauri -- build
~~~

El instalador NSIS aparece en src-tauri/target/release/bundle/nsis/. Vite por sí solo sirve la interfaz; para usar SQLite y las carpetas inicia el comando de Tauri.

## Primer encargo

1. Crea el espacio “Estudio Bruma”.
2. En Seleccionar carpeta elige “Estudio Demo” dentro de Laboratorio. Para otro cliente crea una carpeta vacía hermana desde el diálogo.
3. Registra “Cartel de temporada” y “Portada”. Abre sus carpetas. Si la fecha local es 20 de noviembre de 2026, las rutas relativas serán **11-20-26/Cartel de temporada** y **11-20-26/Portada**.
4. Añade manualmente un archivo ficticio al cartel. Pulsa Medir tamaño o vuelve a registrar el mismo nombre para comprobar la reutilización.
5. Cierra todas las ventanas y vuelve a iniciar la app. Selecciona el cliente y comprueba su historial.

## Ubicación y operación

El directorio de datos de Tauri para org.creativeworkspace.poc contiene workspace.sqlite3 y Laboratorio. En una instalación normal de Windows se ubica bajo %LOCALAPPDATA%. SQLite guarda la raíz relativa, la fecha, el nombre, el estado de preparación y el último error de preparación. Al elegir una raíz, la app exige un hijo directo y vacío de Laboratorio. Cada cliente tiene una raíz exclusiva. Pueden usarse acentos en los nombres de cliente. Los nombres de carpeta y encargo se restringen a ASCII en esta fase.

Las acciones de la aplicación crean directorios, consultan metadatos o abren Explorer. Si falla la creación, el registro se conserva y admite reintento. Si se retiran archivos o carpetas fuera de la app, el historial sigue disponible.

## Código y pruebas

| Ruta | Responsabilidad |
| --- | --- |
| src/ | Interfaz React, estados de actividad y presentación del tamaño |
| src-tauri/src/main.rs | Comandos Tauri, preparación del laboratorio y coordinación |
| src-tauri/src/fsops.rs | Componentes válidos, handles de directorio y escaneo |
| src-tauri/src/store.rs y src-tauri/sql/ | Persistencia, esquema y registro idempotente |
| src-tauri/src/tests.rs | Seis pruebas Rust sobre temporales ficticios |
| tests/ | Seis pruebas Node y dos comprobaciones independientes de Win32 con Python |

**Resultado de esta entrega.** Pasaron las seis pruebas Node, incluida la lectura en un segundo proceso de datos escritos en SQLite en disco. La comprobación Win32 de creación, lectura, reutilización y bloqueo de renombrado con un handle abierto pasó. El entorno denegó crear la junction de prueba y ese caso quedó sin verificar. Cargo no está disponible y la caché de npm carece de dependencias. Tampoco se pudo resolver registry.npmjs.org. Quedan pendientes compilación, seis pruebas Rust, prueba de ventana WebView2, selector, Explorer e instalador. Este paquete contiene el código fuente; la primera compilación confirmada es el siguiente hito.

**Reproducibilidad.** Los lockfiles se generarán al instalar las dependencias por primera vez en una máquina conectada. Revisa y versiona package-lock.json y src-tauri/Cargo.lock tras validar esa compilación. Para verificaciones posteriores utiliza npm ci y cargo test --locked --manifest-path src-tauri/Cargo.toml.

[Decisiones de arquitectura](docs/arquitectura.md) · [Validación detallada en Windows 11](docs/validacion-windows.md) · [Instrucciones para colaboradores y agentes](AGENTS.md)

## Próxima fase propuesta

Completar la aceptación de Windows y medir con un árbol representativo antes de ampliar el modelo. Después incorporar scopes, revisiones vinculadas a la carpeta original y recuperación manual con enlace externo más una nueva ruta. Conservar la historia de cada vínculo y probar la restauración con archivos ausentes.

Licencia MIT. El repositorio local puede inicializarse desde el ZIP con git init -b main. La publicación remota requiere elegir y confirmar el destino.

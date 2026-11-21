# Creative Workspace · PoC 0.3

Aplicación local para Windows x64. Cada cliente tiene su espacio, scopes, encargos, revisiones, entregas y decisiones de conservación. La etiqueta estable publicada es `v0.2.0`. El desarrollo de esta versión corresponde a `dev/poc-0.3`. Licencia [MIT](LICENSE).

## Primer inicio y restauración

Cierra la versión anterior. Extrae el ZIP de la 0.3 y abre `bin/CreativeWorkspace.exe`. Requiere WebView2. Para compilar desde el repositorio, consulta la [guía de instalación](docs/instalacion.md).

El primer inicio muestra tres opciones:

- **Sí** prepara una copia migrada de la base local anterior. Si es una instalación nueva, crea la base de trabajo.
- **No** abre un selector para restaurar una copia SQLite de Creative Workspace. Selecciona un respaldo consistente, generado con la versión anterior cerrada o mediante las herramientas de copia de SQLite.
- **Cancelar** cierra la aplicación.

La 0.3 usa `workspace-v3.sqlite3` bajo el directorio de datos local de `org.creativeworkspace.poc`. La base anterior `workspace.sqlite3` queda disponible. Una vez activada la copia v3, los siguientes arranques usan esa copia. Las modificaciones posteriores en ambas versiones son independientes. El respaldo contiene los registros administrativos; las carpetas de materiales se consultan en sus rutas registradas.

## Entregas y recuperación

1. Desde **Encargos**, busca por nombre, fecha o ID. Abre **Entregas y conservación**.
2. **Trabajo finalizado** describe el encargo. El medio, la fecha y las observaciones describen cada entrega. Puedes asignarla al encargo original o a una revisión concreta. Todos los medios admiten enlace opcional, incluido el trabajo freelance.
3. **Verificar manualmente** permite anotar los materiales comprobados y confirmar su disponibilidad. La aplicación conserva la fecha de esa confirmación. Abrir un enlace o marcar el trabajo como finalizado deja pendiente la comprobación.
4. Marca por separado **Conservar archivos locales**, **Proteger carpeta** y **Revisar para futura limpieza**. Son decisiones administrativas del encargo y no ejecutan operaciones de disco. La protección es una marca de aplicación, no un cambio en permisos NTFS.
5. Si la copia original es inaccesible, consulta la ruta histórica y las entregas previas. Puedes abrir un enlace registrado con el navegador predeterminado y recuperar los materiales por tu cuenta. En **Nueva revisión**, activa **Vincular una carpeta existente de este cliente** y selecciona la subcarpeta de trabajo. Se conserva tanto la revisión anterior como el vínculo original.

## Scopes

1. Selecciona un cliente ficticio y abre **Scopes**. Pega, por ejemplo:

       Prioridad 1: Ilustración de otoño
       P2: Guía editorial

2. Pulsa **Analizar instrucciones**. Corrige títulos y prioridades en la vista previa. Puedes quitar la marca **Crear carpeta** o usar **Añadir elemento manual**. Guardar registra el texto original completo además de los elementos editados.
3. En otro scope escribe «P2: Ajuste de ilustración». Selecciona **Revisión**, busca el trabajo anterior y elige su nombre, fecha e ID. La revisión usa la carpeta vinculada. Si falta, el scope conserva la relación y muestra un aviso.
4. Abre **Scopes históricos** para revisar cada fecha, prioridad y encargo. Un mismo trabajo puede aparecer en varios scopes. Los encargos preexistentes también se pueden vincular.

El analizador toma una línea no vacía como candidato, acepta viñetas, prioridades P1 a P99 y encabezados «Prioridad 2». Las prioridades alta, media y baja equivalen a 1, 2 y 3. Un encabezado de prioridad se hereda en las líneas siguientes hasta el próximo encabezado. Los términos de ajuste o revisión al inicio sugieren una clasificación. Confirma la vista previa, especialmente si el texto copiado contiene encabezados o instrucciones de varias líneas. La prioridad es opcional.

## Carpetas e identidad

Cada alta recibe un ID propio. El primer encargo usa su título como nombre de carpeta cuando está disponible. Ante colisión con una carpeta, un archivo o una ruta ya vinculada, el sistema intenta «Nombre [ID]» y luego un sufijo numerado. Un encargo nuevo nunca adopta una carpeta de encargo preexistente. La fecha MM-DD-AA sí se comparte. Las raíces siguen limitadas a hijos de Laboratorio y exclusivas de un cliente.

Los nombres de encargos admiten Unicode, incluidos acentos, caracteres no latinos y emoji. Una carpeta admite hasta 72 unidades UTF-16 para el título. Se rechazan separadores, caracteres de control, dispositivos DOS, tilde ASCII de alias corto, espacios exteriores y punto final. Las raíces mantienen las reglas ASCII de 0.1. Los elementos administrativos sin carpeta y las descripciones de revisión admiten hasta 240 caracteres.

## Desarrollo reproducible

Instala Node 24.3 o superior, Rust estable MSVC, las herramientas de escritorio de C++ con Windows SDK y WebView2. Desde la raíz:

~~~powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
cargo test --locked --manifest-path src-tauri/Cargo.toml -- --skip junction_is_never_followed
npm.cmd run tauri -- dev
~~~

Compilar el ejecutable con frontend integrado:

~~~powershell
npm.cmd run tauri -- build --no-bundle
~~~

El resultado queda en src-tauri/target/release/creative-workspace.exe. Para generar un instalador NSIS ejecuta npm.cmd run tauri -- build. La entrega incluye el ejecutable de escritorio sin firma. Los lockfiles de npm y Cargo están versionados.

## Pruebas y aceptación

Consulta el [reporte de validación 0.3](docs/validacion-0.3.md), las [decisiones de arquitectura](docs/arquitectura.md) y la [guía para agentes](AGENTS.md). Para la aceptación de funcionalidades heredadas, usa también la [guía Windows de la 0.2](docs/validacion-windows.md).

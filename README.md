# Creative Workspace · PoC 0.2

Aplicación local para Windows 11 con espacios de cliente, encargos y scopes históricos. Esta versión continúa la PoC 0.1 y mantiene su identificador de aplicación, su directorio Laboratorio y su base SQLite.

## Repositorio y versiones

La etiqueta `v0.2.0` identifica la versión estable. `main` contiene la base estable y `dev/poc-0.3` es la rama para el siguiente ciclo. El código se distribuye con la [licencia MIT](LICENSE).

Para ejecutar desde una copia de Git, sigue la [instalación para Windows](docs/instalacion.md). Para usar el ejecutable ya compilado, sigue el procedimiento del ZIP de distribución.

## Probar la entrega

Cierra la PoC 0.1 y extrae el ZIP en una carpeta nueva. En el paquete de entrega, abre bin/CreativeWorkspace.exe. El ejecutable x64 incluye el frontend y requiere WebView2. Al iniciar, migra los registros 0.1 existentes en una transacción. Para conservar una copia que también abra con 0.1, puedes copiar workspace.sqlite3 con ambas versiones cerradas antes del primer inicio. Su ubicación habitual es %LOCALAPPDATA%/org.creativeworkspace.poc/. Las pruebas automatizadas usan bases independientes.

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
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm.cmd run tauri -- dev
~~~

Compilar el ejecutable con frontend integrado:

~~~powershell
npm.cmd run tauri -- build --no-bundle
~~~

El resultado queda en src-tauri/target/release/creative-workspace.exe. Para generar un instalador NSIS ejecuta npm.cmd run tauri -- build. La entrega incluye el ejecutable de escritorio sin firma. Los lockfiles de npm y Cargo están versionados.

## Verificación de esta versión

- Node: 10 pruebas aprobadas. Analizador, presentación y SQLite en disco.
- Rust en Windows: 14 pruebas aprobadas de 15. La prueba de junctions falló al crear el enlace ficticio: el entorno denegó mklink /J. La aserción sobre el recorrido del enlace sigue pendiente en Windows con ese permiso.
- TypeScript, Vite y compilación release de Tauri completados. La interacción con la ventana y el ciclo de cierre/reapertura de la 0.2 con datos de la 0.1 requieren aceptación local. Los tests automatizados cubren la reapertura de bases ficticias.
- Windows 11: el usuario verificó creación, apertura, medición y persistencia en la versión 0.1.

[Arquitectura y migración](docs/arquitectura.md) · [Pruebas manuales de Windows](docs/validacion-windows.md) · [Guía para agentes](AGENTS.md). Licencia MIT.

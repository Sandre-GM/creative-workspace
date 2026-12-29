# Avisos para distribuir Creative Workspace en Windows

El código propio se ofrece bajo MIT. Cada recurso de terceros conserva sus propios términos. Esta guía complementa los [avisos del repositorio](../public/licenses/) y el [inventario generado en la compilación](../scripts/distribution-notices.mjs). [Inspección del candidato privado 0.6.0](hito-e-2-candidato-0.6.0.md)

## Comprobación de E.3

El perfil estable de ensayo añadió el actualizador y TLS. El índice indicó 305 entradas y 195 textos únicos, con ring y sus textos de BoringSSL, rustls, reqwest, minisign-verify y Tauri Updater. tauri-plugin 2.7.4 es una herramienta de construcción sin texto propio en la raíz del crate. El inventario identifica su versión y origen. Las cinco fuentes MPL siguen disponibles localmente, verificadas con Cargo.lock. Cotejar el paquete final tras consolidar. [Preparación E.3](hito-e-3-firma-distribucion.md)

Microsoft documenta expresamente la inclusión del instalador independiente Evergreen para uso sin conexión. E.2 comprobó la firma Microsoft del archivo concreto. Antes de publicar, conservar los términos aceptados al obtener el redistribuible definitivo, su versión, firma y huella, y comprobar sus obligaciones de redistribución. [Distribución oficial para equipos sin conexión](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

## Resultado de E.2

El flujo NSIS contiene la licencia del proyecto, nueve avisos versionados, el inventario de 267 entradas y las cinco fuentes MPL de la tabla siguiente en `licenses/mpl`. El generador verifica cada archivo .crate contra Cargo.lock y publica sus huellas y enlaces en `licenses/third-party.txt`. Los destinatarios pueden abrir los .crate como tar.gz. Se incluyen los cinco de forma conservadora, incluidas las macros. [Preguntas frecuentes de Mozilla](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)

Se cotejaron los textos de IBM Plex Sans, Lucide, NSIS, Tauri y WebView2 con los archivos empaquetados. El instalador Evergreen x64 incluido tiene firma Microsoft válida. Antes de distribuir fuera del ensayo privado queda revisar los términos del redistribuible exacto, los componentes nativos y sus avisos. [Distribución de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

Mauricio diseñó la identidad actual y se le acredita en el inventario. Permanecen separadas la acreditación del icono anterior y la revisión de los cuatro adjuntos históricos. [Procedencia](hito-e-1-2-identidad-visual.md) · [E.1](hito-e-1-preparacion-publica.md)

| Componente | Código fuente y repositorio | Instalador o aplicación distribuida |
| --- | --- | --- |
| Creative Workspace | Conservar copyright y licencia MIT del proyecto. Confirmar derechos de las contribuciones históricas. | Adjuntar el texto MIT y su aviso. El icono requiere acreditación de procedencia por separado. |
| IBM Plex Sans | Conservar OFL 1.1 y avisos de las cuatro fuentes. Respetar sus condiciones de modificación y nombres reservados. | Mantener OFL y avisos junto con las fuentes incrustadas y conservar la licencia de los archivos tipográficos. [SIL OFL](https://openfontlicense.org/open-font-license-official-text/) |
| Lucide y dependencias npm | Conservar ISC de Lucide. El grafo de ejecución del lockfile declara MIT, ISC o Apache-2.0/MIT. Tailwind CSS declara MIT. | Inspeccionar JS, CSS, fuentes y recursos finales. Incluir los avisos de los paquetes efectivamente redistribuidos y conservar los NOTICE aplicables si se usa la opción Apache. [Lucide](https://lucide.dev/license) · [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Tauri, Rust y SQLite | Mantener los términos de las dependencias que se copien o se modifiquen. El wrapper `libsqlite3-sys 0.35.0` declara MIT y SQLite se publica en el dominio público. El grafo incluye también licencias BSD, Zlib y Unicode, entre otras. | Inventariar el grafo efectivo, recursos finales y textos de licencia. Conservar avisos de Tauri, dependencias Rust, wrapper SQLite y atribuciones pertinentes a las versiones distribuidas. [Tauri](https://github.com/tauri-apps/tauri) · [SQLite](https://sqlite.org/copyright.html) |
| NSIS y plantilla | Conservar avisos de la plantilla adaptada de Tauri, licencias de NSIS y del plugin auxiliar. | Comparar versión, stubs, compresión y plugins efectivamente empaquetados con los avisos versionados de NSIS, Tauri y sus componentes. [Licencia NSIS](https://nsis.sourceforge.io/License) |
| WebView2 | Distinguir SDK y enlaces Rust del redistribuible Microsoft. Mantener los avisos incluidos en el repositorio. | Inspeccionar y cotejar la versión exacta del Evergreen Standalone Installer, su autorización de redistribución, términos y avisos. Incluir los avisos de SDK y enlaces Rust cuando proceda. [Distribución de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) |
| Tauri Updater y TLS | La prueba incorpora updater 2.14.1 Apache-2.0/MIT, reqwest 0.13.5 MIT/Apache-2.0, rustls 0.23.49 Apache-2.0/ISC/MIT, rustls-webpki 0.103.17 ISC, ring 0.17.14 Apache-2.0 **y** ISC y minisign-verify 0.3.2 MIT. | Generar avisos con las mismas características Cargo que el candidato y cotejar dependencias nuevas y cambios de versión. Para ring conservar también avisos de BoringSSL y demás código de terceros del paquete aplicables a la distribución. |
| Archivos MPL 2.0 | Mantener MPL y avisos de los archivos cubiertos y sus modificaciones. MIT sigue aplicando al código propio separado. | Si el binario distribuye código cubierto, ofrecer acceso razonable al fuente correspondiente e indicar al destinatario cómo obtenerlo. Conservar versiones exactas, modificaciones aplicables y avisos. [MPL 2.0, `3](https://www.mozilla.org/en-US/MPL/2.0/) · [Guía de Mozilla](https://www.mozilla.org/en-US/MPL/2.0/FAQ/) |

## Fuentes candidatas bajo MPL 2.0

El grafo normal de Windows x64 contiene estos cinco candidatos. Verificar qué archivos se redistribuyen, en particular si los resultados de la macro incluyen material cubierto. Conservar la evidencia de cómo se identificó el código efectivo. Para los componentes que se distribuyan, comprobar que el enlace exacto funciona y preservar una copia de las fuentes ofrecidas, con cualquier modificación aplicable.

- [cssparser 0.37.0](https://crates.io/crates/cssparser/0.37.0)
- [cssparser-macros 0.7.1](https://crates.io/crates/cssparser-macros/0.7.1)
- [dtoa-short 0.3.5](https://crates.io/crates/dtoa-short/0.3.5)
- [option-ext 0.2.0](https://crates.io/crates/option-ext/0.2.0)
- [selectors 0.38.0](https://crates.io/crates/selectors/0.38.0). El archivo local del crate no contiene un LICENSE en la raíz. El aviso MPL complementario ya está en `public/licenses` y el inventario señala el fuente exacto.

## Comprobación del candidato en E.2

1. Registrar SHA del código, huellas del instalador y de los insumos externos, versión del compilador, lockfiles y características Cargo efectivas. Conservar el inventario npm de lo integrado en el frontend.
2. Inspeccionar la carga útil del NSIS, binario, recursos, fuentes y avisos instalados. Cotejar términos del WebView2 offline exacto y los avisos de cada componente NSIS redistribuido.
3. Comparar el índice generado con el binario efectivo. Resolver licencias compuestas, fuentes correspondientes bajo MPL y avisos o archivos omitidos por el generador. Entregar la información de acceso al código cubierto a los destinatarios del instalador.
4. Revisar derechos gráficos e históricos por separado. Validar el mismo conjunto final antes de firmar y publicar.

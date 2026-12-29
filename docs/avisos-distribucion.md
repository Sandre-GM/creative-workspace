# Avisos para distribuir Creative Workspace en Windows

El código propio se ofrece bajo MIT. Cada recurso de terceros conserva sus propios términos. Esta guía complementa los [avisos del repositorio](../public/licenses/) y el [inventario generado en la compilación](../scripts/distribution-notices.mjs). [Inspección del candidato privado 0.6.0](hito-e-2-candidato-0.6.0.md)

## Distribución vigente desde E.4.2.1

La compilación estable usa WebView2 instalado por Windows o por el usuario desde Microsoft. El paquete deja de redistribuir el runtime, por lo que se cierra el pendiente de aceptación ligado a ese redistribuible para esta entrega. Se conservan los avisos del SDK, enlaces Rust, SmartScreen y restantes dependencias. El EXE de v0.5.0 se retiró de la release. Si se redistribuye en el futuro, habrá que resolver los términos aplicables y comunicar las fuentes MPL a sus destinatarios. [Informe](hito-e-4-2-1-webview2.md)

## Fuentes de v0.5.0 y 0.6.0

Para obtener el código MPL 2.0 original, descarga cada archivo de esta tabla, comprueba su SHA-256 con Get-FileHash y ábrelo como tar.gz. La lista procede del inventario extraído del NSIS histórico y del [Cargo.lock de aa31551](https://github.com/Sandre-GM/creative-workspace/blob/aa3155136cc71559fc6ec499fcd2f4167ad2c732/src-tauri/Cargo.lock). El [lockfile web](https://github.com/Sandre-GM/creative-workspace/blob/aa3155136cc71559fc6ec499fcd2f4167ad2c732/package-lock.json) fija las dependencias npm. El lockfile de Rust también incluye cssparser 0.38.0 y selectors 0.41.0, ausentes del inventario Windows histórico. Se cotejaron los cinco archivos originales sin parches con la revisión histórica.

| Fuente descargable | SHA-256 |
| --- | --- |
| [cssparser 0.37.0](https://static.crates.io/crates/cssparser/cssparser-0.37.0.crate) | `8c9cdaae01d5ed7882b04d795e7f752f46ff52d2fa3b50a20d28c464510bba98` |
| [cssparser-macros 0.7.1](https://static.crates.io/crates/cssparser-macros/cssparser-macros-0.7.1.crate) | `d045de693cb712d0b22c6a64be5b953f67b3ce00ab5ad3dd5d8b441886ab8e1a` |
| [dtoa-short 0.3.5](https://static.crates.io/crates/dtoa-short/dtoa-short-0.3.5.crate) | `cd1511a7b6a56299bd043a9c167a6d2bfb37bf84a6dfceaba651168adfb43c87` |
| [option-ext 0.2.0](https://static.crates.io/crates/option-ext/option-ext-0.2.0.crate) | `04744f49eae99ab78e0d5c0b603ab218f515ea8cfe5a456d7629ad883a3b6e7d` |
| [selectors 0.38.0](https://static.crates.io/crates/selectors/selectors-0.38.0.crate) | `8adfa1c298912827b8a28b223b3b874357397ae706e6190acd9bf28cee99114d` |

En 0.6.0 los mismos archivos acompañan al índice third-party.txt en licenses/mpl. Al distribuir 0.5.0, comunicar este apartado a cada destinatario y enlazarlo junto a la descarga histórica, sin alterar sus adjuntos. Mantener copias disponibles si cambia el registro. [MPL §3.2](https://www.mozilla.org/en-US/MPL/2.0/)

## WebView2 Evergreen en E.4.2

La [licencia oficial de Evergreen](https://developer.microsoft.com/microsoft-edge/api/eula/webview2?locale=en-us) se identifica en el campo evergreenHtml del cuadro de descarga de Microsoft. SHA-256 del HTML UTF-8 revisado `ce6fa83e57c338256e5cabe9e1eea83076c271b0fdb253408213eeb08859d7b6`. Corresponde a los términos actuales, sin acreditar qué texto se aceptó en 0.5.0.

Las secciones 1–3 y 9 permiten distribuir código objeto obtenido directamente de Microsoft con una aplicación de funcionalidad sustancial propia. Mantener el runtime intacto, sus avisos y licencias independientes. Evitar sugerir patrocinio, imponer licencias de fuente al runtime o facilitar accesos directos de descarga de Microsoft. Revisar las obligaciones de defensa e indemnidad y las de privacidad. El aviso adicional de actualización para Windows 7 y 8.1 queda fuera del soporte Windows 11.

El [aviso de SmartScreen](../public/licenses/WebView2-Evergreen.txt) acompaña al paquete nuevo y debe mostrarse también antes de la descarga de ambos instaladores. Antes de la apertura, establecer cómo exigir a distribuidores y usuarios externos condiciones que protejan el componente y a Microsoft al menos en la misma medida. La mera presencia del aviso o una descarga pública directa no demuestra aceptación. Revisar también las condiciones históricas y la procedencia del redistribuible previo. Si el mecanismo de distribución resulta insuficiente, reconsiderar la entrega antes de abrir el repositorio.

## Cotejo definitivo de 0.6.0

El [NSIS de main](hito-e-4-2-distribucion-definitiva.md#resultado-del-paquete-estable) contiene los once avisos fijos, incluido el aviso de SmartScreen, y el índice de 305 entradas y 195 textos. Se cotejaron los bytes de los avisos, las cinco fuentes MPL contra Cargo.lock y sus cinco descargas directas contra el lockfile histórico. Se mantienen los avisos complementarios de E.2 y la identificación de tauri-plugin como herramienta de compilación. NSIS.txt coincide con COPYING y se identificaron las cinco DLL del paquete NSIS y su complemento Tauri. Evergreen 1.3.329.19 coincide con el archivo firmado obtenido directamente de Microsoft y con la huella de E.2. Queda pendiente la aceptación externa descrita arriba.

## Resultado de E.4.1

El NSIS histórico v0.5.0 contiene diez avisos fijos y el inventario de dependencias. Se cotejaron MIT, OFL, ISC, los avisos de NSIS y Tauri y los componentes de WebView2. El instalador independiente Evergreen histórico tiene firma Microsoft válida. Microsoft documenta distribuir el instalador independiente oficial dentro del instalador de la aplicación. Para el paquete definitivo, registrar el archivo exacto con su versión, firma, huella y términos de descarga. [Distribución de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

El paquete histórico incluye el texto MPL y enlaza el fuente de `selectors`. Si se autoriza su distribución, completar las instrucciones de acceso al código fuente correspondiente de los componentes MPL efectivamente distribuidos. Para 0.6.0 se cotejaron los cinco archivos .crate con Cargo.lock y se reutiliza la evidencia de empaquetado de E.2 y E.3. Repetir el cotejo de la carga útil final y conservar el acceso a las fuentes. [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/)

La procedencia del icono histórico generado con ChatGPT y la autoría y autorización de los recursos de Effic Work quedaron documentadas. El instalador anterior sigue privado por las rutas personales de compilación. [Inspección, procedencia y pendientes](hito-e-4-1-revision-distribucion.md)

## Comprobación de E.3

El perfil estable de ensayo añadió el actualizador y TLS. El índice indicó 305 entradas y 195 textos únicos, con ring y sus textos de BoringSSL, rustls, reqwest, minisign-verify y Tauri Updater. tauri-plugin 2.7.4 es una herramienta de construcción sin texto propio en la raíz del crate. El inventario identifica su versión y origen. Las cinco fuentes MPL siguen disponibles localmente, verificadas con Cargo.lock. Cotejar el paquete final tras consolidar. [Preparación E.3](hito-e-3-firma-distribucion.md)

Microsoft documenta expresamente la inclusión del instalador independiente Evergreen para uso sin conexión. E.2 comprobó la firma Microsoft del archivo concreto. Antes de publicar, conservar los términos aceptados al obtener el redistribuible definitivo, su versión, firma y huella, y comprobar sus obligaciones de redistribución. [Distribución oficial para equipos sin conexión](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

## Resultado de E.2

El flujo NSIS contiene la licencia del proyecto, nueve avisos versionados, el inventario de 267 entradas y las cinco fuentes MPL de la tabla siguiente en `licenses/mpl`. El generador verifica cada archivo .crate contra Cargo.lock y publica sus huellas y enlaces en `licenses/third-party.txt`. Los destinatarios pueden abrir los .crate como tar.gz. Se incluyen los cinco de forma conservadora, incluidas las macros. [Preguntas frecuentes de Mozilla](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)

Se cotejaron los textos de IBM Plex Sans, Lucide, NSIS, Tauri y WebView2 con los archivos empaquetados. El instalador Evergreen x64 incluido tiene firma Microsoft válida. Antes de distribuir fuera del ensayo privado queda revisar los términos del redistribuible exacto, los componentes nativos y sus avisos. [Distribución de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

Mauricio diseñó la identidad actual y se le acredita en el inventario. E.4.1 documenta ambas identidades y el resultado de la revisión histórica. [Procedencia](hito-e-4-1-revision-distribucion.md#procedencia-y-redistribución-gráfica)

| Componente | Código fuente y repositorio | Instalador o aplicación distribuida |
| --- | --- | --- |
| Creative Workspace | Conservar copyright y licencia MIT del proyecto. Confirmar derechos de las contribuciones históricas. | Adjuntar el texto MIT y su aviso. Aplicar la procedencia y autorización documentadas para los recursos gráficos. |
| IBM Plex Sans | Conservar OFL 1.1 y avisos de las cuatro fuentes. Respetar sus condiciones de modificación y nombres reservados. | Mantener OFL y avisos junto con las fuentes incrustadas y conservar la licencia de los archivos tipográficos. [SIL OFL](https://openfontlicense.org/open-font-license-official-text/) |
| Lucide y dependencias npm | Conservar ISC de Lucide. El grafo de ejecución del lockfile declara MIT, ISC o Apache-2.0/MIT. Tailwind CSS declara MIT. | Inspeccionar JS, CSS, fuentes y recursos finales. Incluir los avisos de los paquetes efectivamente redistribuidos y conservar los NOTICE aplicables si se usa la opción Apache. [Lucide](https://lucide.dev/license) · [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Tauri, Rust y SQLite | Mantener los términos de las dependencias que se copien o se modifiquen. El wrapper `libsqlite3-sys 0.35.0` declara MIT y SQLite se publica en el dominio público. El grafo incluye también licencias BSD, Zlib y Unicode, entre otras. | Inventariar el grafo efectivo, recursos finales y textos de licencia. Conservar avisos de Tauri, dependencias Rust, wrapper SQLite y atribuciones pertinentes a las versiones distribuidas. [Tauri](https://github.com/tauri-apps/tauri) · [SQLite](https://sqlite.org/copyright.html) |
| NSIS y plantilla | Conservar avisos de la plantilla adaptada de Tauri, licencias de NSIS y del plugin auxiliar. | Comparar versión, stubs, compresión y plugins efectivamente empaquetados con los avisos versionados de NSIS, Tauri y sus componentes. [Licencia NSIS](https://nsis.sourceforge.io/License) |
| WebView2 | Distinguir SDK y enlaces Rust del redistribuible Microsoft. Mantener los avisos incluidos en el repositorio. | Inspeccionar y cotejar la versión exacta del Evergreen Standalone Installer, su autorización de redistribución, términos y avisos. Incluir los avisos de SDK y enlaces Rust cuando proceda. [Distribución de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) |
| Tauri Updater y TLS | La prueba incorpora updater 2.14.1 Apache-2.0/MIT, reqwest 0.13.5 MIT/Apache-2.0, rustls 0.23.49 Apache-2.0/ISC/MIT, rustls-webpki 0.103.17 ISC, ring 0.17.14 Apache-2.0 **y** ISC y minisign-verify 0.3.2 MIT. | Generar avisos con las mismas características Cargo que el candidato y cotejar dependencias nuevas y cambios de versión. Para ring conservar también avisos de BoringSSL y demás código de terceros del paquete aplicables a la distribución. |
| Archivos MPL 2.0 | Mantener MPL y avisos de los archivos cubiertos y sus modificaciones. MIT sigue aplicando al código propio separado. | Si el binario distribuye código cubierto, ofrecer acceso razonable al fuente correspondiente e indicar al destinatario cómo obtenerlo. Conservar versiones exactas, modificaciones aplicables y avisos. [MPL 2.0 §3](https://www.mozilla.org/en-US/MPL/2.0/) · [Guía de Mozilla](https://www.mozilla.org/en-US/MPL/2.0/FAQ/) |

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

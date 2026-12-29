# Hito E.1.2 · Identidad visual de Effic Work

Effic Work es el nombre comercial aprobado. Creative Workspace sigue identificando el repositorio, la arquitectura, los binarios y el historial técnico. La publicación privada 0.5.0 sigue vigente. El propietario aprobó 0.6.0 como próxima versión, sujeta a la aceptación del candidato.

## Autoría y recursos

Mauricio diseñó la identidad visual y aportó los archivos originales en [assets/branding](../assets/branding/). Se conservaron los archivos originales. Los SVG contienen trazados y estilos internos de relleno. Se comprobó la ausencia de scripts, eventos, entidades, referencias externas y fuentes enlazadas. La entrega incluye una sola combinación de colores, con transparencia.

| Recurso | Uso |
| --- | --- |
| [app-icon.png.png](../assets/branding/app-icon.png.png) | Icono original de 1024 × 1024. Fuente de las variantes nativas |
| [symbol.svg](../assets/branding/symbol.svg) | Isotipo en la pantalla HTML inicial |
| [logo-horizontal.svg](../assets/branding/logo-horizontal.svg) | Inicialización, barra lateral y Configuración → Acerca de |
| [vertical_logo.svg](../assets/branding/vertical_logo.svg) | Bienvenida de un perfil nuevo |

Las vistas SVG del logotipo recortan únicamente el margen transparente de la mesa de trabajo. El color, las proporciones y los trazados proceden de los originales. Los títulos de ventana de desarrollo, laboratorio y aceptación siguen identificando sus perfiles.

Se ejecutó `npm.cmd run tauri -- icon assets/branding/app-icon.png.png --output <directorio-temporal>` y se incorporaron únicamente `src-tauri/icons/icon.ico` y `src-tauri/icons/icon.png`. El ICO contiene 16, 24, 32, 48, 64 y 256 px. El PNG técnico es de 512 px. Se comprobaron el canal alfa y la legibilidad de las variantes pequeñas al tamaño real sobre blanco y gris claro. El ICO sirve a Windows, al instalador y al desinstalador.

## Identidad de Windows y efecto en bases previas

Tauri conserva `productName`, `mainBinaryName`, `publisher` y el identificador operativo `org.creativeworkspace.app`. NSIS conserva el modo por usuario, el directorio bajo `%LOCALAPPDATA%\Programs\org.creativeworkspace.app` y las claves de fabricante y desinstalación derivadas del identificador. El nombre visible en el asistente, en aplicaciones instaladas y en los accesos se configura por separado. NSIS renombra un acceso de 0.5.0 únicamente si apunta al ejecutable de esa instalación y el destino está libre. Conserva el archivo del acceso y su AppUserModelID al renombrarlo. Si el nombre nuevo está ocupado por otro acceso, conserva ambos archivos y deja ese caso para revisión.

El cambio de marca no introduce migraciones. Continúa vigente el esquema v13 de esta rama y la migración existente desde la v12 publicada. Por configuración se conservan las rutas administrativas, la resolución del perfil WebView2, los perfiles aislados y el mecanismo de actualización.

## Decisiones de publicación

- MIT para el proyecto, con los avisos de terceros aplicables. Conservar el historial y la autoría de Git y las referencias técnicas de campo no confidenciales.
- Conservar las publicaciones históricas, con la revisión de sus adjuntos pendiente. Mantener `main` como rama estable y distribuir mediante GitHub Releases.
- Exigir firma de Tauri Updater. Authenticode queda pospuesto. Abrir el repositorio cuando se resuelvan los pendientes de publicación.
- Registrar la procedencia de la nueva identidad por separado. Los derechos del icono histórico y la revisión de los cuatro adjuntos de v0.5.0 siguen pendientes. [Hallazgos y adjuntos de E.1](hito-e-1-preparacion-publica.md)

## Validación y aceptación

- `npm.cmd test` pasó 90 pruebas. `npm.cmd run build` compiló la interfaz. `cargo test --locked --manifest-path src-tauri/Cargo.toml` pasó 116 pruebas, incluidas las regresiones de junctions y bases previas, con 13 ignoradas por configuración.
- `node tests/ui-smoke.cjs`, `node tests/ui-smoke.cjs --settings` y `node tests/ui-smoke.cjs --settings-update` pasaron con Edge y datos ficticios. Se verificaron la carga y la proporción de los logotipos desde bienvenida a Acerca de en configuraciones Full HD, QHD y tamaños de ventana reducidos. También se inspeccionaron capturas del arranque HTML y de la bienvenida.
- `npm.cmd run build:app` generó el ejecutable y compiló NSIS con el redistribuible WebView2. El instalador local conserva el nombre de archivo técnico y su metadata de Windows muestra **Effic Work**, versión 0.5.0. Se verificaron la plantilla generada y las referencias a recursos. El instalador quedó como artefacto local de compilación, sin ejecutar.
- Para aceptar visualmente, ejecuta `npm.cmd run dev:lab` en un perfil de laboratorio con datos ficticios. En un perfil nuevo, observa el isotipo de arranque y el logotipo vertical de bienvenida. Pulsa **Empezar**, comprueba el logotipo de la barra lateral y abre **Configuración → Acerca de**. Repite con la ventana al ancho mínimo y maximizada. Comprueba el título de laboratorio y el icono en la barra de tareas.
- En E.2, probar en una VM o cuenta aislada la transición desde 0.5.0 con datos ficticios. Cotejar carpeta de instalación, registro único de desinstalación, accesos de Inicio y escritorio (incluidos anclajes y colisiones), WebView2, iconos del Shell, SQLite y actualización firmada. La aceptación de E.1.2 usa el laboratorio. El candidato comercial se prepara en E.2 tras autorización.

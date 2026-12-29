# Effic Work 0.6.0 · Candidato privado E.2

27 de diciembre de 2026. Mauricio aceptó definitivamente la identidad de E.1.2. La versión 0.6.0 está congelada para evaluación privada. Quedan pendientes la aceptación del propietario y la autorización de cualquier intervención posterior.

## Identificación del paquete

| Campo | Resultado |
| --- | --- |
| NSIS Windows x64 por usuario | `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/Creative Workspace_0.6.0_x64-setup.exe` |
| Tamaño | 300 080 779 bytes (286,18 MiB) |
| SHA-256 del NSIS | `185f03538f2f8368916ca776c3a7301932ed6d05ad174dfab1da9fdf303a5540` |
| SHA-256 del ejecutable dentro del paquete | `86b6024eb9fc6556df86bb87f3f716ff8b2b0dceb23776b939dc21cdc1efc098` |
| Versión | 0.6.0 en package.json, ambos lockfiles raíz de cada proyecto, Cargo.toml, configuración Tauri, JS integrado, ejecutable y NSIS |
| Identidad | Effic Work en ventana, instalador, registro y accesos. Creative Workspace en el nombre técnico del archivo, editor configurado y propiedades del ejecutable. `CreativeWorkspace.exe`, `org.creativeworkspace.app`, instalación por usuario y perfil WebView2 del mismo identificador |
| Canal | Distribución privada sin Authenticode ni firma de producción. Actualizador opcional excluido del grafo de distribución. La futura publicación requiere firma Tauri Updater |

## Estado del código y construcción

Base publicada de `dev/poc-0.5` en `e79d643a2aded8a11f2e25311cac8a1547b4d5e7` más modificaciones locales. La copia de compilación en `src-tauri/target/e2-060` contiene los fuentes de aplicación, pruebas, scripts, configuración, recursos y licencia. Se extrajo `src/JobRequest.tsx` directamente de HEAD (blob `5af722808a4759dba8fd34b64ee05949a5628916`). El archivo de trabajo conservó el blob `5c52172bdb688a949d3a38af090946c6e3926a13`. Se cotejaron las 151 entradas de `inputs.sha256` después de compilar. SHA-256 de ese inventario local en formato CRLF: `6ee84a89374026f469742713b63c4d04dd4d084ae57377bd703e4979da48bb58`.

Node 26.8.1, npm 11.19.0, Rust 1.100.0 MSVC, React 19.3.1, Vite 7.3.8 y Tauri 2.12.7. Se instaló con `npm.cmd ci --no-audit --no-fund` en la copia porque faltaba Vite en caché. Se usó el destino Cargo compartido de la raíz técnica y la función de distribución con bloqueo de dependencias. Los cambios de E.2 en los lockfiles se limitan a las versiones propias. Los cambios previos de Cargo pertenecen a D. El esquema sigue en v13.

La inspección del ejecutable anterior detectó rutas del perfil de compilación. Para reproducir la corrección, desde la raíz de la copia de compilación usa una sesión PowerShell dedicada y estas opciones. El destino compartido de esta ejecución era el directorio padre de la copia. En otro árbol ajusta únicamente ese destino.

```powershell
$env:CARGO_TARGET_DIR = (Resolve-Path ..).Path
$env:CARGO_ENCODED_RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=/build/user" + [char]31 + "--remap-path-prefix=$((Get-Location).Path)=/build/effic"
npm.cmd run build:app
```

El remapeo pertenece a esta compilación. Antes de distribuir una reconstrucción hay que repetir la inspección y calcular otra huella. Los archivos en target se regeneran durante las compilaciones. Conservar el paquete y su inventario juntos antes de limpiar el destino.

## Pruebas nuevas

| Comprobación | Evidencia |
| --- | --- |
| `npm.cmd test` y `npm.cmd run build` | 90/90. TypeScript y Vite correctos en el paso previo al empaquetado |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml` | 116 aprobadas, 0 fallidas y 13 ignoradas por defecto |
| Ejecuciones explícitas de pruebas ignoradas | 6 aprobadas. Reinicio en WebView2 con SHA de SQLite estable, enlace simbólico de directorio, inicialización y tres mediciones de inventario y limpieza. Los otros siete casos son seis auxiliares de procesos y una inspección interactiva de Explorer que quedó pendiente |
| WebView2 con `laboratory,custom-protocol` | Una prueba adicional con frontend integrado. Espacio disponible en 419 ms y navegación de 122,4 ms en una muestra temporal |
| `node tests/ui-smoke.cjs` | 76/76 combinaciones de escenario, resolución y escala. Recorrido base y opciones `--related`, `--memberships`, `--job-context`, `--cleanup`, `--storage-scan`, `--toast-copy`, `--history`, `--settings`, `--settings-update` y `--supervised`. Edge con perfiles temporales e IPC ficticio, incluyendo Full HD, QHD y ventanas reducidas |
| Actualizador en laboratorio | Una prueba HTTPS local adicional con MockRuntime y copia del NSIS completo, firma y CA efímeras. Rechazó certificado sin confianza, descarga interrumpida y firma incorrecta. Verificó la descarga de los 300 080 779 bytes. Solo se descargó y verificó la copia |

Las suites cubrieron altas, carpetas, scopes, encargos relacionados, revisiones, entregas, verificación, cierre, archivo, papelera administrativa, historial y recuperación. Se comprobaron autorizaciones e invalidación, bloqueo de pendientes, reconocimiento de retiradas anteriores, reaparición, rutas históricas, Unicode y rutas largas, omisiones, cancelación y concurrencia. La interfaz ejercitó tarjetas, listas, navegación, acciones adaptables, progreso, notificaciones, copia, marca y Configuración.

El ensayo de descarga adaptó temporalmente `tests/updater-lab` para firmar una copia del paquete, usar 0.6.0 y comprobar longitud sin precargarlo en el proceso cliente. Muestreo cada 60 ms del proceso Rust de pruebas, con máximos de 801 628 160 bytes privados y 436 355 072 residentes. Incluye el ensayo de firma inválida y el reintento. El consumo merece revisión en equipos con poca memoria antes de activar el canal.

Advertencias de herramientas: npm avisó del script de instalación de esbuild, Vite ignoró directivas de cliente de Lucide, Cargo señaló 15 funciones o tipos de laboratorio sin uso y Tauri avisó del sufijo .app para macOS. Git advirtió sobre normalización LF/CRLF. La primera comparación del ejecutable detectó tres bytes distintos. Se localizaron en la marca interna de formato que Tauri cambia de UNK a NSS durante el empaquetado.

## Transición instalada y recuperación

Se compilaron dos paquetes de ensayo a partir de `v0.5.0` en `aa3155136cc71559fc6ec499fcd2f4167ad2c732` y de la copia del candidato. Compartieron la identidad exclusiva `org.creativeworkspace.e2-6f19ac`, fabricante, binario y rutas de prueba. Se diferenciaron los nombres de los accesos con un sufijo común. Se usaron plantillas NSIS de cada versión, WebView2 ya instalado y paquetes reducidos sin recursos de licencias. La instrumentación del frontend de prueba pulsó Empezar y registró una preferencia sintética en localStorage para cotejarla al reabrir.

Se ejecutaron los dos NSIS directamente con `/S` en la misma sesión de Windows y con perfil de aplicación aislado. Se abrió y cerró el MVP, se sembraron nueve filas ficticias vinculadas en v12 y se ejecutó la actualización directa a 0.6.0 con la aplicación cerrada. La ventana pasó de Creative Workspace a Effic Work. El registro mostró una entrada de desinstalación para la identidad, versión y directorio esperados. Los dos accesos del escritorio e Inicio cambiaron de nombre y conservaron el destino y su SHA-256 individual. La nueva instancia leyó el valor anterior de localStorage. No se alteraron anclajes de Windows.

Se compararon todas las filas de las 19 tablas originales con el respaldo y las tablas correspondientes de las 21 de v13. La huella v12 antes y después fue `9ecab359dd30c9546ad0c5a028931af44b92051defe4bf4a64d824643c948498`. Una copia v13 se restauró con la API SQLite en un temporal vacío y coincidió en todas las tablas. Las cuatro bases devolvieron integridad correcta y cero infracciones de claves foráneas. Se desinstaló únicamente el ensayo. Se retiraron ejecutable, registro y accesos y quedó la v13 ficticia en su perfil separado.

## Carga útil y licencias

Se descomprimió el flujo sólido zlib del NSIS real y se recorrieron sus 27 bloques. Se reconocieron cabecera, imagen, componentes internos de desinstalación, cinco DLL de NSIS, Evergreen, ejecutable y 16 recursos de licencias y fuentes. Se compararon hashes con los originales y el script generado. Se identificaron dentro del ejecutable los recursos Tauri de HTML, CSS, JS, cuatro fuentes WOFF2 y nueve avisos. El HTML y JS integran los diseños de Mauricio. Coinciden los seis tamaños del ICO entre 16 y 256 px en el ejecutable y en NSIS.

El inventario tiene 267 entradas y 162 textos deduplicados. Incluye dependencias de compilación y tipos. Las cinco entradas sin texto directo tienen avisos separados para alloc-stdlib, selectors y las tres bibliotecas webview2-com. Se incluyeron las fuentes MPL verificadas contra Cargo.lock, junto a los avisos MIT, OFL, ISC, BSD y otros aplicables. NSIS.txt coincide con COPYING. [Matriz de avisos](avisos-distribucion.md)

| Insumo | SHA-256 |
| --- | --- |
| WebView2 Evergreen x64, versión de archivo del instalador 1.3.329.19, 295 200 992 bytes, firma Microsoft válida | `3676000d661ef2532b384d985c4e508862f3f7c0426a9e7c66895c28d9f0c8ac` |
| makensis.exe | `4ec390d0f96f9728507fbc2f4e91311dd90bfc6c8ddfe2159357b3651ae151c0` |
| nsis_tauri_utils.dll | `5ba143b5db4a87d32d6e7802e033330aae56cbceabe0d1e3ba41948385ad4709` |
| package-lock.json | `bf908970aad262466f4f7de436f920dce283b0047f0b19e918f5f639e0a84777` |
| src-tauri/Cargo.lock | `36aa7367dca9adeaa5ec3dae4b41630cd7041d02285eef2d63d74c88670124a2` |

La inspección de recursos, archivos de fuentes y cadenas del binario y del frontend no detectó datos creativos, bases reales, rutas personales de compilación, credenciales, claves privadas, certificados de prueba ni artefactos del laboratorio. La cadena de cabecera SQLite procede de la biblioteca integrada y la URL local del puerto 1420 de la configuración de desarrollo. El actualizador de producción está inactivo. La revisión estática tiene alcance limitado sobre los binarios de terceros.

## Evidencia previa y pendientes

- Se reutilizan [D.3](hito-d-3-integracion-actualizador.md) y [D.4](hito-d-4-validacion-actualizaciones.md) para ausencia de consultas del actualizador al arrancar, descarga manual, protección de trabajos, respaldo WAL, paquetes erróneos, interrupción inducida y reparación por reinstalación. La prueba nueva de interfaz también comprobó la ausencia de búsqueda antes de la acción manual. El portapapeles real se acreditó en [C.1](hito-c-1.md). En E.2 se probaron la ruta nativa y el flujo simulado. Se evitó sustituir el contenido existente del portapapeles.
- Queda ejecutar el paquete exacto en una VM limpia y con una instalación 0.5.0 de ensayo. Falta comprobar el asistente interactivo, WebView2 ausente, la caché de iconos de la barra de tareas, anclajes y colisiones de accesos. La prueba equivalente acredita el flujo entre versiones aisladas. Windows puede requerir volver a anclar.
- Falta desconectar un volumen físico de prueba durante el análisis. Las regresiones de ausencias, cancelación y errores parciales cubren parte del riesgo. Quedan sin medir los tiempos de fallo del dispositivo. Se omitieron cortes eléctricos y agotamiento de disco. Falta la prueba en equipos de poca memoria y en Actions.
- Antes de publicar, cerrar los términos de redistribución del Evergreen exacto y la revisión final de avisos nativos. Siguen pendientes por separado los derechos del icono histórico y la inspección de los cuatro adjuntos de v0.5.0. [Revisión de E.1](hito-e-1-preparacion-publica.md)

## Aceptación y recuperación por el propietario

1. En una VM o cuenta Windows de ensayo, verifica el SHA-256 del instalador. Usa únicamente una raíz ficticia, cierra la aplicación y conserva el instalador anterior y una instantánea comprobada de v12.
2. Ejecuta el NSIS en esa cuenta. Abre Effic Work desde Inicio y comprueba 0.6.0, SQLite 13, icono, título, accesos y preferencias. Revisa cliente, encargos, scope, revisión, entrega y ruta tras reiniciar. Ensaya copia de ruta y retirada manual con material ficticio.
3. Si falla, cierra las instancias y conserva el perfil completo con diarios y respaldos. Verifica una restauración en destino vacío con integridad, claves foráneas e igualdad de filas. Reinstala la versión compatible con la instantánea elegida. Las entradas posteriores de v13 quedan fuera de v12. [Procedimiento de recuperación](instalacion.md#actualización-y-recuperación)

## Consolidación propuesta

1. **D.1 a D.4.** Agrupar informes D, arquitectura, instalación, Configuración y panel, IPC, guardas, respaldo y actualización, manifiesto, flujo privado de Actions, scripts de ensayo, configuración de aceptación, cambios Rust y Cargo, pruebas de Configuración, distribución y laboratorio de actualizaciones.
2. **E.1 y E.1.2.** Agrupar revisión de publicación, matriz de avisos, identidad visual y sus originales, iconos, HTML, BrandLogo, declaraciones Vite, bienvenida, barra lateral, textos de limpieza, Configuración, títulos de perfiles y plantilla NSIS.
3. **E.2.** Agrupar metadatos 0.6.0 en npm, Cargo, Tauri y fixtures, avisos y fuentes MPL, recursos de distribución y documentación de cierre. Separar por fragmentos los archivos compartidos entre hitos. Revisar el índice, los nuevos recursos y ambos lockfiles. Excluir la edición local de JobRequest, las bases, los instaladores y los temporales.

El índice quedó vacío. El candidato procede de un árbol local y aún requiere consolidación autorizada. Se recomienda condicionar E.3 a la aceptación del propietario, a cerrar las validaciones de distribución y a repetir la compilación desde la revisión consolidada.

## Novedades para la futura publicación

Effic Work 0.6.0 estrena la identidad visual diseñada por Mauricio. La revisión de almacenamiento reconoce retiradas manuales, conserva las rutas históricas y avisa si reaparece una carpeta. Ahora puedes copiar rutas, seguir el progreso de los análisis y consultar la versión y el perfil en Configuración. La primera apertura desde 0.5.0 prepara una copia verificada en SQLite v13 y conserva la base anterior. El paso desde 0.5.0 requiere instalación manual.

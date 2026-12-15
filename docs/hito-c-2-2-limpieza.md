# C.2.2 · Rendimiento del flujo de limpieza

14 de diciembre de 2026. CW-011 implementada y probada en Windows con datos sintéticos. Pendiente la aceptación en WebView2 y Explorer del laboratorio. [Contexto vigente](../PROJECT_CONTEXT.md) · [Backlog](backlog.md)

El propietario repitió C.2.1 con los mismos 29,4 GiB. El análisis tardó menos de un minuto frente a los 10–13 minutos estimados antes. La barra, los contadores y la navegación funcionaron y no reapareció la pantalla blanca en esa ejecución. El propietario observó esperas en autorización, preparación y apertura de una carpeta pesada. El tiempo de cada etapa quedó sin cronometrar en campo. [Evidencia de C.2.1](hito-c-2-1-rendimiento.md)

## Recorridos y decisiones

| Operación | Antes de C.2.2 | En C.2.2 |
| --- | --- | --- |
| Analizar almacenamiento | Dos pasadas de metadatos de la raíz y de cada carpeta que solo requiere medición, descubrimiento de raíz y jornadas, y dos pasadas SHA-256 por candidato completo. Si la raíz fue parcial, el candidato se comprueba primero por metadatos y se excluye de la lectura de contenido cuando también resulta parcial. | Mismo motor y mismas condiciones de cálculo. |
| Autorizar limpieza | Valida el contexto, fija la ruta y coteja el digest del inventario mediante dos pasadas SHA-256 de esa carpeta. Mantiene el escritor de SQLite durante la lectura. | Las dos pasadas se ejecutan fuera de la transacción de escritura, con la ruta fijada. Una transacción breve vuelve a cotejar candidato, digest, ciclo, verificación y pertenencia antes de registrar el consentimiento. Si el escritor está ocupado en ese punto, la comprobación se puede reintentar. |
| Reevaluar después de autorizar | Proyecta los estados del inventario desde SQLite. La ficha puede comprobar por ruta sus revisiones sin observación. | Mantiene la proyección y las consultas de disponibilidad sin recorrer los archivos ni recalcular hashes. |
| Revisar selección | Muestra la instantánea y el dictamen disponible. Al pulsar por primera vez **Abrir en Explorador**, prepara por adelantado todas las carpetas elegibles de la selección. | El diálogo sigue usando la instantánea. Procesa cada carpeta cuando el usuario pide abrirla. Omitir una carpeta carece de recorrido. |
| Preparar la carpeta | Repite las dos pasadas SHA-256 de cada carpeta elegible, aunque se vaya a abrir una sola. | Ejecuta dos pasadas en la carpeta actual. Conserva sus handles, coteja el contexto vigente y registra la comprobación en la misma solicitud de apertura. |
| Solicitar Explorer | El segundo comando hace otras dos pasadas SHA-256 de la carpeta actual y después solicita la apertura. | Comprueba la ruta por el handle y solicita la apertura con la evidencia recién obtenida en esa operación. Cero lecturas de contenido adicionales. |
| Finalizar y confirmar retirada | Si la carpeta sigue presente, coteja la huella para distinguir contenido modificado. Si falta, valida la raíz y los ancestros y comprueba la ausencia. Confirmar manualmente vuelve a comprobarla antes de guardar. | Mantiene el cotejo de contenido en carpetas presentes y la comprobación por ruta en ausencias. La autorización se invalida al observar una huella incompatible o perdida. |

Un digest de inventario favorable incluye identidades físicas, metadatos y contenido. Las dos pasadas comparan observaciones independientes. Una sustitución o edición con tamaño y fecha conservados puede dejar los metadatos aparentes iguales. Por eso se conserva la relectura al autorizar, al preparar y al confirmar el estado de una carpeta presente. La autorización permanece específica de cliente, carpeta, encargo, ciclo, entrega y verificación. Se reaplica el evaluador de protección, solapamientos, trabajos pendientes y elegibilidad antes de abrir. Los cambios de política durante la lectura impiden registrar la decisión o solicitar Explorer.

La apertura permite revisar el destino exacto en el flujo manual. Mantener un único cotejo exhaustivo en esa misma solicitud conserva el bloqueo previo a la revisión y evita reutilizar una comprobación antigua entre dos comandos. Windows recibe una solicitud de apertura por la ruta comprobada. La retirada permanece a cargo del usuario. Ante un resultado de ausencia o modificación, el flujo conserva el análisis posterior que actualiza el total del cliente y permite comparar tamaños. Las etapas anteriores prescinden de ese análisis completo.

La barra de comprobación comunica validación, lectura de evidencia, confirmación y solicitud a Explorer según la etapa nativa. La lectura prolongada muestra bytes acumulados. La cancelación va ligada a la operación y al cliente y se atiende entre entradas, durante bloques de lectura y antes de escribir o abrir. La finalización puede prevalecer si la señal llega después del último control. Una llamada en curso al sistema operativo puede tardar hasta regresar.

## Mediciones controladas

Tres repeticiones por versión en Windows con Rust debug y SQLite en `TempDir`. Dos encargos verificados en una jornada, cada uno con 51 archivos en dos niveles y 33 605 632 bytes. Los archivos se modificaron después de verificar para requerir autorización. Las medianas miden el código nativo. Explorer se sustituyó por un adaptador que comprueba la ruta exacta. Sus tiempos incluyen la solicitud en la aplicación y excluyen el arranque y renderizado del Explorer real. La caché del sistema y la carga del host pueden variar. El análisis se cronometra aparte del proceso de apertura.

| Etapa | Antes, ms | Después, ms | Pasadas y bytes de contenido antes → después |
| --- | ---: | ---: | --- |
| Análisis completo | 216,4 | 204,0 | 4 de metadatos + 4 de evidencia en ambos casos · 134 422 528 B en ambos casos |
| Autorizar una carpeta | 76,7 | 77,0 | 2 de evidencia en ambos casos · 67 211 264 B en ambos casos |
| Reevaluar el encargo | 2,3 | 2,1 | 0 · 0 B en ambos casos |
| Preparar antes de la primera apertura | 154,3 | 75,4 | 4 → 2 de evidencia · 134 422 528 → 67 211 264 B |
| Solicitar apertura | 77,9 | 2,3 | 2 → 0 de evidencia · 67 211 264 → 0 B |
| Preparación y primera apertura, extremo a extremo | **233,0** | **77,7** | **6 → 2 de evidencia · 201 633 792 → 67 211 264 B** |
| Finalizar con carpeta presente | 73,3 | 72,0 | 2 de evidencia en ambos casos · 67 211 264 B en ambos casos |
| Finalizar con carpeta ausente | 6,9 | 6,9 | 0 pasadas de árbol · 0 B en ambos casos |
| Confirmar retirada | 6,0 | 5,7 | 0 pasadas de árbol · 0 B en ambos casos |

Los bytes contabilizan lecturas entregadas al cálculo SHA-256, incluidas las servidas por caché. Las pasadas cuentan las mediciones recursivas desde cada unidad. El descubrimiento y el sondeo de ancestros son consultas adicionales de metadatos. Cada pasada de evidencia calculó 51 SHA-256 de archivo por carpeta, además de las huellas de dos directorios y la huella agregada. Para la primera apertura de esta selección se pasó de 306 a 102 hashes de archivo. En una revisión individual, se pasa de cuatro a dos pasadas de evidencia entre preparar y abrir. La autorización conserva su volumen de lectura. El ahorro adicional al revisar una selección depende de cuántas carpetas se abran.

## Validación y alcance

- `npm.cmd test`, 85 pruebas. `npm.cmd run build`, compilación correcta. Las advertencias Vite sobre directivas de Lucide ya estaban presentes.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml`, 114 pruebas aprobadas y 13 omitidas por defecto. Incluye aislamiento de cliente, colisiones, junctions, reincorporación de carpetas, dependencias pendientes, verificación, restauración v2 y v13. La regresión de C.2.2 comprueba escritura concurrente durante la lectura, cambio de protección, contención, cancelación, cambios de contenido con fecha y tamaño conservados, integridad y claves foráneas. Pasaron por separado el cronometraje `bench_cleanup_stages` y la prueba Windows `inventory_skips_directory_symlink`.
- `node tests/ui-smoke.cjs` y los recorridos `--cleanup`, `--storage-scan` y `--supervised`, 24 configuraciones aprobadas en Edge con IPC ficticio. Se usaron perfiles temporales fuera del sandbox tras el fallo de arranque de su proceso GPU dentro del sandbox. La preparación secuencial, la cancelación, el retorno de foco y la confirmación manual se ejercitaron sobre la compilación React.
- SQLite v13 conserva el esquema y sus registros. El trabajo se realizó en `dev/poc-0.5`, sobre `ca64889`, con los cambios locales previos y `src/JobRequest.tsx` preservados. El índice de Git quedó vacío. La versión comercial sigue en 0.5.0.
- Código. `src-tauri/src/{cleanup,inventory,main,scan_access,storage_scan,store}.rs`, `src/{CleanupReview,StorageScanProgress}.tsx` y `tests/{cleanup-review,storage-scan}.cjs`. Continuidad. `PROJECT_CONTEXT.md`, `docs/{arquitectura,backlog,hito-b-limpieza,hito-c-2,hito-c-2-1-rendimiento,hito-c-2-2-limpieza}.md`.

## Aceptación manual en Windows

1. Ejecuta `npm.cmd run dev:lab` con dos carpetas ficticias verificadas. Conserva los materiales de la prueba de 29,4 GiB donde están. Cronometra el análisis y, en una carpeta modificada tras verificar, la autorización. Cancela una comprobación en curso, confirma que la carpeta sigue requiriendo autorización y reintenta.
2. Selecciona ambas carpetas y abre la primera desde la revisión. Cronometra desde el clic hasta Explorer y anota por separado la etapa de evidencia y la solicitud de apertura. Comprueba la ruta y omite la segunda para verificar que carece de comprobación anticipada. Repite con una modificación posterior o una protección para comprobar el bloqueo.
3. Aparta manualmente una carpeta nueva de prueba, vuelve a la revisión y confirma la retirada. Verifica la ausencia, el filtro **Limpiadas** y el historial de entrega. Repite dejando la carpeta en su sitio para comprobar que no se registra una retirada. Informa los tiempos con el perfil de compilación y el volumen.

## Cierre funcional del Hito C

14 de diciembre de 2026. El propietario acept? CW-011, el progreso y la retroalimentaci?n de las comprobaciones y confirm? satisfactoriamente la retirada manual en laboratorio. Se conservan la revalidaci?n de contenido e identidad, la elegibilidad por cliente y ciclo y la comprobaci?n de ausencia. Los tiempos por etapa del informe corresponden al ensayo sint?tico.

# Hito C.2 · Progreso y control del análisis

14 de diciembre de 2026 · CW-008 implementada · Aceptado por el propietario en laboratorio

## Progreso y resultados

React genera un identificador de operación y abre un canal de respuesta Tauri dentro de la invocación. Cada mensaje lleva el identificador y el cliente. React descarta mensajes ajenos o tardíos. La barra dorada de 4 px está debajo del encabezado y permanece visible al navegar. Identifica el espacio en análisis y permite cancelar también desde otro cliente. Archivos conserva e identifica los datos del análisis anterior hasta recibir el resultado definitivo.

Rust comunica **preparación**, **medición de la raíz**, **identificación de carpetas**, **medición de carpetas**, **actualización de observaciones**, **evaluación** y **confirmación**. Durante la medición de carpetas se informa cuántas se observaron del conjunto descubierto, con actualizaciones intermedias espaciadas al menos 180 ms. El inicio y el cierre de la etapa se comunican aparte. Las demás fases son indeterminadas. El conteo aprovecha el recorrido existente y no representa tiempo de ejecución.

La actualización de observaciones y su proyección se validan en la misma transacción. La cancelación es cooperativa y se comprueba antes de confirmar. Un error de escritura o una cancelación atendida antes del último punto de control deja la instantánea anterior. Si la petición de cancelación llega después de ese punto, el resultado definitivo puede ser de éxito. La respuesta de una solicitud de cancelación anterior carece de efecto sobre la ejecución siguiente. Los avisos de acceso o lecturas parciales siguen los estados conservadores del inventario y se distinguen mediante un toast de advertencia. Los cambios externos siguen siendo posibles y la evaluación requiere sus revalidaciones habituales.

## Exclusión de operaciones

Se conserva un inventario activo por proceso. Una reserva nativa impide iniciar el inventario si el cliente ya tiene una mutación incompatible y excluye dichas mutaciones del mismo cliente mientras se ejecuta. La reserva abarca desde la admisión hasta que termina el trabajo y se libera también en caso de error. Las operaciones de almacenamiento que se excluían entre sí mantienen esa exclusión por cliente.

- Se reservan las altas y reintentos de encargos, los cambios que crean o vinculan revisiones, las transiciones de ciclo, entrega, verificación y conservación, el retiro y restauración administrativos, las decisiones de limpieza, las comprobaciones que escriben observaciones y la medición individual.
- Siguen disponibles la navegación, consulta y búsqueda, historial, enlaces registrados, copia y apertura de rutas validadas, edición de metadatos administrativos y asociaciones documentales que preservan los vínculos físicos. También siguen disponibles las mutaciones de otros clientes. Las raíces registradas son inmutables en estos flujos y el alta de un espacio sigue exigiendo una raíz disjunta.

La reserva vive en la memoria del proceso. SQLite conserva la atomicidad al escribir y puede hacer esperar brevemente a otro escritor durante la transacción final, que incluye la proyección de candidatos. Los recorridos de archivos comprueban sus condiciones al observar, y los comandos de limpieza conservan su propia revalidación. La aplicación no puede impedir modificaciones desde Explorer u otras aplicaciones mientras se analiza.

## Pruebas y archivos

- `npm.cmd test` pasó 85 pruebas y `npm.cmd run build` compiló correctamente.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` pasó 108 pruebas, con 9 omitidas en la suite ordinaria. Las regresiones nuevas usan TempDir y comprueban la exclusión en ambos sentidos, cambios de otro cliente, cancelación en distintas fases, reversión ante fallo de escritura y distinción de resultados parciales.
- Pasaron 50 configuraciones en Edge con IPC ficticio entre el recorrido general y `--storage-scan`, `--cleanup`, `--toast-copy`, `--job-context`, `--memberships`, `--related` y `--supervised`. Se probaron QHD, Full HD, escalado al 125 % y ventanas reducidas. El recorrido de análisis comprueba también que una respuesta tardía de cancelación no afecta a la siguiente ejecución. La aceptaci?n posterior se documenta al final de este informe.

El cambio se concentra en [inventario](../src-tauri/src/inventory.rs), [reserva de concurrencia](../src-tauri/src/scan_access.rs), [coordinador React](../src/useStorageScan.ts), [barra de progreso](../src/StorageScanProgress.tsx) y los puntos de entrada de mutaciones en Rust y sus vistas. Las pruebas específicas están en [tests_inventory.rs](../src-tauri/src/tests_inventory.rs), [tests.rs](../src-tauri/src/tests.rs), [storage-scan.cjs](../tests/storage-scan.cjs) y [cleanup-review.cjs](../tests/cleanup-review.cjs).

## Aceptación manual

En Windows, abre `npm.cmd run dev:lab` con dos clientes ficticios. Analiza las carpetas de uno y alterna entre Archivos, un encargo y el segundo cliente. Comprueba que el encabezado identifica al cliente correcto, que el conteo aparece después del descubrimiento y que se conservan los resultados anteriores durante el recorrido. Desde el mismo cliente, intenta cambiar producción o conservación. Desde el segundo, comprueba que las mutaciones propias y las consultas permanecen disponibles.

Cancela un análisis durante un recorrido largo y verifica que el aviso de cancelación aparece después de completarse el IPC, que las mediciones anteriores siguen visibles y que se puede reintentar. Repite con un archivo de muestra temporalmente inaccesible para comprobar la advertencia y el bloqueo de limpieza que corresponda.

### Resultado de la prueba de campo

El análisis finalizó a las 15:52:50 con 29,4 GiB, 368 archivos medidos en el encargo y ocho omisiones. El propietario estima entre 10 y 13 minutos. La observación parcial bloqueó la limpieza. La navegación permaneció disponible. La demora, la actividad dentro de cada carpeta y la ventana blanca motivaron C.2.1. [Diagnóstico y nueva prueba de aceptación](hito-c-2-1-rendimiento.md)

En la repetición de C.2.1 el propietario informó menos de un minuto sobre los mismos 29,4 GiB. Confirmó la barra, los contadores de archivos y bytes y la navegación durante el análisis. Las demoras que observó al autorizar, preparar y abrir la carpeta se registraron en CW-011. [Diagnóstico del flujo de limpieza](hito-c-2-2-limpieza.md)

## Cierre funcional del Hito C

14 de diciembre de 2026. El propietario acept? el progreso y la experiencia del an?lisis en laboratorio. La cancelaci?n con la muestra de campo queda sin resultado espec?fico registrado.

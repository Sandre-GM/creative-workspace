# PoC 0.4.6 experimental

Rama `dev/poc-0.4`, base `9b8dc61088e95601eb9d63db1e4540e4620f197d`. La limpieza asistida actúa exclusivamente sobre una muestra ficticia en el laboratorio temporal. Las bases existentes conservan el esquema 10.

## Decisiones y evidencia

| Etapa | Resultado |
| --- | --- |
| A · Enlaces nativos | En Windows 11, el error 1314 impidió crear symlinks inicialmente. Con el Modo de desarrollador habilitado manualmente y sin elevación, la salida de PowerShell aportada por el usuario muestra las ocho comprobaciones del validador aprobadas. Incluyen junction, symlink de archivo y de directorio, omisión de sus destinos, bloqueo y conservación del testigo. También pasó `inventory_skips_directory_symlink`. El alcance de esta evidencia es la detección y exclusión durante el análisis. [Registro de la etapa A en el informe B](poc-0.4.6-b.md) |
| B · Concurrencia | La versión anterior liberaba la protección del nombre de la carpeta antes de `RecycleItem`. Un segundo proceso confirmó el bloqueo de solicitudes de escritura y borrado mientras se mantenían las fijaciones. La seguridad durante una transferencia efectiva quedó sin demostrar y se retiró la llamada de traslado del flujo de aplicación. [Diagnóstico y prueba entre procesos](poc-0.4.6-b.md) |
| B2 · Decisión | Se pospuso el reciclaje automático. Las API del Shell evaluadas carecen de una condición por identidad NTFS esperada para el traslado. Renombrar por handle a una ubicación intermedia del mismo volumen preservaría la identidad en el primer paso, pero obligaría a diseñar recuperación ante interrupciones y a resolver el traslado posterior a Papelera. El Explorador permite que la persona confirme la selección y decida en el momento de actuar. El alcance contempla la concurrencia accidental. Los procesos hostiles con los mismos permisos quedan fuera del modelo. |
| C · Limpieza asistida | Rust revalida identidad, SHA-256, elegibilidad y copia recuperable antes de seleccionar la muestra en el Explorador. El historial registra asistencia, presencia íntegra, ausencia, restauración verificada o incertidumbre. La ausencia deja el destino sin confirmar. El espacio físico figura como **Sin medición**. La prueba nativa anterior verificó la selección en el Explorador. Las regresiones con datos ficticios comprobaron las protecciones y la persistencia. [Recorrido y pruebas](poc-0.4.6-c.md) |
| D · Estabilidad | Las consultas repetidas a WinRT reutilizaban una interfaz de fábrica inválida tras cerrar el entorno WinRT del hilo. Cada consulta obtiene ahora su propia interfaz. La regresión pasó en 15 procesos después de reproducir el cierre original. También pasaron los grupos de pruebas con uno y con tres hilos. [Reproducción y corrección de 0xc0000005](poc-0.4.6-d.md) |

## Validación manual comunicada

El usuario comunicó que abrió el Explorador, retiró la carpeta ficticia, comprobó su ausencia, la restauró, verificó su disponibilidad después de reiniciar y accedió a la carpeta restaurada. Queda pendiente adjuntar un registro de esa sesión para documentar el recorrido manual completo. La apertura nativa y las regresiones citadas arriba tienen sus propios resultados.

## Validación sobre 0.4.6

- `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml` completó la suite con 74 aprobadas, 7 ignoradas preexistentes y 0 filtradas, sin reaparición de `0xc0000005`.
- `npm.cmd test` aprobó 15 pruebas y `npm.cmd run build` completó la compilación.
- `node tests/ui-smoke.cjs --supervised` aprobó las cuatro configuraciones con IPC ficticio. Se ejecutó fuera del sandbox tras el fallo de arranque del proceso GPU de Edge dentro de él.
- La revisión de los comandos de Tauri confirmó que la asistencia recibe el ID y la fecha de análisis de una muestra generada por Rust. El Shell recibe una selección para mostrar en el Explorador. Abrir la Papelera solo abre su vista. El espacio de trabajo conserva la comprobación y la simulación de limpieza.

La validación de estabilidad corresponde al equipo Windows 11 ensayado. La publicación de esta PoC queda sujeta a revisión.

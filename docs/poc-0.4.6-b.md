# PoC 0.4.6-B · Seguridad concurrente del reciclaje

Rama `dev/poc-0.4`, base `9b8dc61088e95601eb9d63db1e4540e4620f197d`. La etapa 0.4.6-A aprobó en Windows 11 sin elevación, con el Modo de desarrollador habilitado. Pasaron las ocho comprobaciones del validador, incluidos la junction y los symlinks nativos de archivo y directorio. También pasó `inventory_skips_directory_symlink`. Se conserva como evidencia de detección y exclusión durante el análisis.

Esta página registra el estado al cierre de B. La decisión de B2, la limpieza asistida y la resolución del fallo de estabilidad se recogen en el [informe consolidado de 0.4.6](poc-0.4.6.md).

## Riesgo y bloqueo

La 0.4.5 comprobaba identidad y contenido con la hoja y sus ancestros fijados. Antes de `RecycleItem` liberaba la fijación de la hoja y conservaba un handle de identidad con `FILE_SHARE_DELETE`. El contenedor de fecha seguía fijado y admitía escrituras para el renombrado de un hijo. La identidad del handle conservado no fija el nombre de la hoja. El contrato publicado de `RecycleItem` recibe un `IShellItem` resuelto por nombre en este flujo y no expone una condición de traslado por identidad NTFS. Comprobar el destino después de la llamada llega demasiado tarde para evitar un traslado incorrecto. [Compartición en Windows](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew) · [Resolución por nombre](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-shcreateitemfromparsingname) · [Contrato de RecycleItem](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itransfersource-recycleitem)

Ambos accesos al laboratorio usan la misma comprobación en Rust. Con la hoja y los ancestros fijados, se valida la selección, la identidad y el contenido. Se comprueban también la copia, el testigo y el historial administrativo. Se registra **Comprobación bloqueada** antes de reservar un intento de traslado. El código de aplicación ya no llama a `RecycleItem`. Las bases existentes conservan sus datos y su esquema. Los intentos anteriores se pueden consultar y los resultados inciertos siguen impidiendo otro envío.

## Evidencia por fase

| Fase | Comprobación |
| --- | --- |
| Antes de una llamada | Un segundo proceso comenzó después de abrir las fijaciones y terminó antes de liberarlas. Windows devolvió 32 al solicitar escritura o `DELETE` sobre la hoja y al solicitar `DELETE` o permiso de crear subdirectorios sobre el contenedor de fecha. La regresión nativa de renombrado del laboratorio también conservó la identidad y el testigo. |
| Durante una llamada efectiva | El flujo actual bloquea el envío antes del Shell. Queda pendiente demostrar una transferencia que mantenga la identidad autorizada durante toda la llamada. |
| Después del bloqueo | Dos solicitudes quedaron registradas como comprobaciones bloqueadas. Se conservaron la identidad, la muestra, la copia y el testigo. No hubo retirada ni reserva física. La regresión con un resultado de Shell sintético conservó el estado ambiguo y rechazó otro intento. |

Para reproducir el bloqueo y la comprobación nativa de compartición, ejecuta `cargo test --locked --manifest-path src-tauri/Cargo.toml recycle_preflight_blocks_with_pins_held -- --nocapture`. La prueba genera su propio laboratorio temporal.

## Regresiones y límites de ejecución

- Rust aprobó 65 pruebas en la corrida filtrada. Las dos comprobaciones del entorno nativo se ejecutaron y aprobaron por separado. Se excluyeron las pruebas nativas de enlaces ya acreditadas en 0.4.6-A.
- La corrida agrupada anterior terminó con `0xc0000005 (STATUS_ACCESS_VIOLATION)` mientras ejecutaba la comprobación de ubicación. Esa prueba aprobó aislada. La causa del cierre no se ha determinado.
- `npm test` aprobó 15 pruebas y `npm run build` completó la compilación. El recorrido supervisado con IPC ficticio quedó sin verificar por un fallo del proceso GPU al arrancar Edge y Chrome en este entorno.

# PoC 0.5-G3-C · Viabilidad de la selección individual

**Decisión: detener G3-C antes de v13.** Windows permitió crear dos entradas mientras Rust mantenía abiertos los handles de todo el árbol inicial. La comprobación de contenido ya había terminado y el Shell había resuelto la carpeta exacta. Esto basta para descartar esas fijaciones como garantía de estabilidad hasta el retorno de la selección.

| Comprobación nativa automatizada | Resultado |
| --- | --- |
| Raíz de la sesión | Rust creó una raíz temporal y conservó su handle desde antes del alta del cliente. La raíz resuelta por ID de encargo desde SQLite coincidió en volumen e identidad de archivo. Una raíz homónima en otro directorio tuvo otra identidad. La comprobación cubre esa sesión viva. |
| Objetos existentes en NTFS local | Otro hilo recibió Win32 32 al solicitar acceso de escritura a los dos archivos y acceso `DELETE` a los archivos, raíz, padre, candidata y subcarpeta. Para el renombrado y la sustitución se probó la apertura con el derecho necesario. |
| Estructura durante la entrega | Con todos los handles abiertos y el PIDL exacto resuelto, el otro hilo creó un archivo en la candidata y un subdirectorio en su hija. La huella SHA-256 coincidía justo antes de esas operaciones y cambió antes de salir de la función de prueba. Los archivos originales, la copia independiente, el testigo y el historial administrativo comprobado conservaron su contenido. La vecina «Portada copia» quedó vacía. |

La resolución del PIDL ejecutó código del Shell real. En el punto donde el adaptador llamaría a `SHOpenFolderAndSelectItems` se ejecutó la comprobación concurrente. No se abrió Explorer. El catálogo de sincronización vacío pertenece al ensayo de compartición y no acredita una ubicación apta para asistencia. Repetir la huella después de seleccionar permitiría detectar el cambio demasiado tarde. [Adaptador de 0.4.6](poc-0.4.6-c.md) · [Contrato de selección del Shell](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/nf-shlobj_core-shopenfolderandselectitems)

## Alcance y alternativas

Las modificaciones de Rust se compilan solo para pruebas. SQLite sigue en v12. La autorización, la persistencia y la reconciliación simuladas conservan el alcance de [G3-B2/B3](poc-0.5-g3-b2-b3.md). No se añadió una acción física a la ficha, a Archivos ni al IPC.

La revisión y comprobación actuales pueden seguir utilizándose con la asistencia bloqueada. Para reconsiderar la selección física, una alternativa de laboratorio por evaluar es crear el árbol desde el inicio bajo un propietario separado, con permisos que impidan a los demás escritores añadir archivos o subdirectorios. El ensayo tendría que cubrir todos los directorios, handles de escritura preexistentes, interrupciones y la restitución de permisos para la operación manual posterior. Esta alternativa requeriría otro ensayo autorizado y no se aplicó a esta base ni a carpetas de trabajo. [Permisos de archivos y directorios en Windows](https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights)

## Repetición en CW-Laboratorio

Desde la raíz del repositorio, ejecutar en Windows sobre NTFS local:

```powershell
cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -- assisted_native_tree_pins_leave_new_entries_possible assisted_native_shell_resolves_only_the_generated_sample recycle_preflight_blocks_with_pins_held --nocapture
```

Resultado observado: tres pruebas aprobadas. La nueva regresión pasa cuando reproduce la creación de ambas entradas. Las otras dos comprueban la resolución exacta con una vecina y las denegaciones de compartición desde un segundo proceso. Los ensayos generan sus propios temporales y bases ficticias. También pasaron las 84 pruebas de Node, la compilación de la interfaz y `cargo check` con `custom-protocol`.

La validación visual, la retirada manual, la restauración y la comprobación posterior por ID quedan pendientes del cierre de este bloqueo. Una eventual sesión física requerirá autorización expresa en CW-Laboratorio. En esa sesión se deberá verificar que solo está seleccionada la candidata y cancelar si Windows propone una eliminación permanente.

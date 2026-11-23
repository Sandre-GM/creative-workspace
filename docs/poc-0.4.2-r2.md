# Validación de Papelera · PoC 0.4.2 R2 para Windows x64

**Estado:** corrección local para repetir la aceptación. Se reprodujeron dos conflictos de apertura en Windows y se comprobó su corrección al renombrar el mismo directorio ficticio en el mismo volumen. Falta demostrar el recorrido completo por la Papelera de Windows.

## Ejecutar en Windows 11

1. Extrae todo el ZIP a una carpeta nueva y abre **Validar-Papelera.cmd** con tu usuario habitual. El resultado de esta compilación se identifica como **Creative Workspace 0.4.2 R2**. El lanzador crea una base independiente y muestra al final la ubicación de su informe. Cada ejecución genera nombres exclusivos.
2. Acepta crear la muestra. El laboratorio contiene una fecha y dos encargos. **Encargo terminado** lleva un sufijo único y contiene `muestra.txt`. **Encargo pendiente** contiene `testigo.txt` y tiene una revisión pendiente vinculada a un scope. Únicamente la primera carpeta puede pasar la evaluación.
3. Comprueba el nombre y la ruta en **Enviar muestra a Papelera** y pulsa **Sí**. Para probar la cancelación usa una ejecución independiente y pulsa **No** en este segundo diálogo.
4. Si se abre la Papelera, busca el nombre completo de **Encargo terminado** que indica el validador. Elige **Restaurar** para ese único elemento. Vuelve al diálogo y pulsa **Aceptar** después de restaurarlo.
5. El informe **resultado.txt** debe indicar **Envío y restauración comprobados**. El historial debe contener **Envío a Papelera confirmado** y **Restauración comprobada**. Ante un resultado parcial revisa el origen y la Papelera antes de repetir. Comparte únicamente el texto de ese informe para continuar el diagnóstico.

## Evidencia y alcance de la corrección

El informe de la primera compilación registró una comprobación satisfactoria y después `RecycleItem` con `0x80270021` (COPYENGINE_E_ACCESS_DENIED_SRC). El usuario también probó que el Explorador reciclaba una carpeta nueva en su Escritorio sin elevación. Son pruebas con ubicaciones y procesos distintos. El informe anterior carece de observaciones posteriores del origen y del testigo.

Repetimos la operación de renombrado en una carpeta temporal nueva, manteniendo el mismo usuario, volumen, contenido y permisos. Cambiamos un solo identificador abierto en cada comparación. Un segundo ensayo Rust repite los contrastes, verifica la identidad de la carpeta y compara los bytes de la muestra y del testigo.

| Condición durante el renombrado | Observación en Windows |
| --- | --- |
| Padre compartido solo para lectura, sin TXT abierto | Error 32 de uso compartido |
| Padre compartido para lectura y escritura, TXT abierto en lectura con permiso compartido de borrado | Error 5 de acceso denegado |
| Mismo padre para lectura y escritura, TXT cerrado y directorio de origen abierto solo para consultar identidad | Renombrado y retorno al origen correctos. Identidad y testigo intactos |
| Intento de renombrar el propio padre mientras su identificador sigue abierto | Operación bloqueada |

Estas comparaciones reproducen dos bloqueos del código original. La contribución de cada uno al HRESULT exacto emitido en el equipo del usuario necesita la ejecución R2 en ese equipo. La prueba controlada se hizo en el directorio temporal para aislar el cambio de identificadores. El Escritorio no se usó como destino alternativo de la aplicación.

## Auditoría nativa

El ejecutable interactivo y el acceso desde Tauri inician el mismo validador. El adaptador inicializa COM en STA, resuelve el elemento de origen vía `SHCreateItemFromParsingName`, obtiene del padre `ITransferSource` con `BHID_Transfer` y resuelve la Papelera conocida de Windows. La llamada es **RecycleItem** con flags 0 y un solo origen generado. El código no construye una operación por lotes con `IFileOperation`. Por ello `PerformOperations`, `GetAnyOperationsAborted` y el progress sink no forman parte de este flujo. Los objetos del Shell se liberan antes de cerrar el apartamento. Se conserva el HRESULT individual original, incluso en respuestas intermedias o sin elemento de retorno.

El cambio queda limitado al laboratorio. Se abre un segundo identificador del directorio de fecha, se comprueba que apunte al mismo objeto y solo entonces se libera el anterior. El nuevo permite la modificación necesaria en su contenido y sigue impidiendo renombrar el propio directorio. El TXT queda cerrado al terminar la comprobación. La aplicación vuelve a evaluar la ubicación, SHA-256, las identidades y los bytes **después de resolver los objetos Shell e inmediatamente antes** de soltar el bloqueo de la carpeta de origen. Mantiene abiertos el identificador de identidad de esa carpeta y sus antecesores durante el traslado.

Una respuesta positiva exige el elemento devuelto por el Shell, su destino en la Papelera, la identidad de la carpeta original en el directorio de reciclaje del mismo volumen, los bytes y la identidad del archivo reciclado, el origen ausente y el testigo íntegro. Tras el traslado se reabre la conexión SQLite para verificar que quedó retirada y fuera de candidatas. Después de restaurar se verifican identidades y contenido, el vínculo del scope, la revisión del testigo, la entrega, su enlace y su verificación. El formulario de aceptación requiere estas comprobaciones. La ejecución real sigue pendiente. La aplicación conserva el mismo esquema SQLite y el mismo evaluador que la entrega anterior.

## Registro diagnóstico y pruebas

El informe identifica el intento, la etapa, el código original cuando el Shell lo entrega, el estado observado del origen, el resultado de comprobar el testigo y la evidencia de destino. Se registran las cancelaciones explícitas del usuario o las indicadas por Windows cuando el origen y el testigo están intactos. Un error con evidencia contradictoria conserva la clasificación parcial o fallida. Una ruta ausente por sí sola nunca confirma un envío.

El validador consulta el nivel de integridad del proceso, si su cuenta coincide con la del Explorador cuando está accesible y los derechos de apertura efectivos de la muestra y de su padre. Comprueba los atributos de las carpetas y del TXT. El registro omite nombres de cuenta, SID y rutas personales. Los valores observados durante las pruebas automatizadas fueron integridad `0x1000`, Explorador sin consultar, derechos `DELETE` y `FILE_DELETE_CHILD` permitidos, carpetas `0x10` y TXT `0x20`.

| Prueba | Resultado |
| --- | --- |
| Node, TypeScript, Vite, Clippy y compilación Tauri x64 | 15 pruebas Node aprobadas. Compilación y análisis estático aprobados |
| Rust | 51 aprobadas en la suite automatizable. Se probó cancelación nativa simulada con SQLite, sustitución del testigo por bytes idénticos con identidad distinta y renombrado comparativo real |
| Interfaz | Cuatro recorridos en Edge con IPC ficticio, a 1366×768 y 1920×1080 con escalado |
| Extremos de seguridad | Se ejecutaron regresiones de protección, concurrencia, cambios de contenido e identidad, errores parciales, reinicio de SQLite y bloqueos por atributos reparse |
| Junction real y symlink real | Fallaron al crear los fixtures: acceso denegado para junction y Win32 1314 para symlink |
| Ensayo completo de reciclaje | Se intentó con el adaptador real. El entorno denegó consultar UserSyncRoots (Win32 5) y el catálogo WinRT (0x80070005) antes del envío. Se observaron el archivo original en su ruta y el testigo íntegro. Sin evidencia de traslado o restauración aquí |

Para repetir la regresión local desde **codigo**, usa `cargo test --locked --manifest-path src-tauri/Cargo.toml date_sharing_and_open_child -- --nocapture`. La [guía de Windows de la 0.4.2](poc-0.4.2.md) contiene los comandos para junctions y symlinks. Utiliza una cuenta de prueba que ya disponga de los permisos correspondientes para crear esos fixtures. Mantén el validador con los permisos habituales.

**Decisión.** Procede repetir el ensayo con una carpeta generada por el lanzador. Mantener deshabilitados los traslados de encargos reales y los lotes. Continúan pendientes el envío y la recuperación efectivos en Windows 11, la prueba de sustitución concurrente dentro de la propia llamada al Shell y la reconciliación de una interrupción real en ese intervalo. La comprobación posterior detecta discrepancias, pero no garantiza exclusión atómica de un tercero.

[Documentación de Windows sobre renombrado de directorios con archivos abiertos](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information) · [Contrato de RecycleItem](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itransfersource-recycleitem).

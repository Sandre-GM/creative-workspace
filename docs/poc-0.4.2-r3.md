# PoC 0.4.2 R3 · Validación en Windows 11

La prueba manual de R2 confirmó el traslado de la muestra y su restauración visible en el equipo del usuario. La comprobación formal de los bytes restaurados con R3 queda pendiente.

## Repetir con datos ficticios

1. Extrae todo el ZIP en una carpeta nueva. Abre **Validar-Papelera.cmd** con tu usuario habitual. El informe debe identificarse como **0.4.2 R3**.
2. Acepta crear la muestra. La aplicación usa un laboratorio temporal nuevo con dos encargos, una base independiente y un archivo identificable en cada carpeta. La primera comprobación registra en SQLite los bytes esperados y su SHA-256 (ambos archivos contienen la misma muestra deliberadamente).
3. En **Enviar muestra a Papelera**, revisa el nombre de la carpeta y pulsa **Sí**. En otra ejecución puedes pulsar **No** para comprobar la cancelación.
4. Después de **Reciclaje confirmado**, busca el nombre completo del encargo terminado en la Papelera, selecciona **Restaurar** y espera a que termine. Pulsa **Aceptar** en el validador. Al comprobar los archivos, el asistente verifica identidad de volumen y archivo, longitud, bytes y SHA-256. El encargo pendiente debe conservar su directorio y su archivo testigo.
5. El resultado satisfactorio dice **Envío y restauración comprobados**. El diálogo indica dónde encontrar **resultado.txt**. Conserva el informe con los dos eventos, las huellas, el tamaño y el HRESULT. Ante un resultado ambiguo inspecciona las ubicaciones antes de iniciar otro ensayo. No hay reintentos automáticos.

## Corrección e historial

R2 ya leía el HRESULT original, pero exigía además un objeto devuelto y una comparación satisfactoria del padre virtual del Shell. Ese requisito podía detener el flujo aun cuando la comprobación física confirmara el destino. El texto del HRESULT por sí solo no revela qué comprobación virtual falló en aquella ejecución.

R3 distingue la información del espacio de nombres del Shell de la prueba física. Acepta S_OK y COPYENGINE_S_DONT_PROCESS_CHILDREN (0x00270008) como respuestas de finalización reconocidas. Exige el identificador abierto del directorio original en la Papelera del mismo volumen, la única entrada esperada verificada por identidad y contenido, origen ausente y testigo íntegro. Otros códigos positivos no reconocidos quedan pendientes de comprobación. El adaptador continúa limitado a un solo directorio generado por Rust.

| Resultado | Evidencia |
| --- | --- |
| Envío confirmado | Código de finalización reconocido y comprobaciones físicas completas |
| Fallido | Origen y testigo intactos con rechazo o ausencia de traslado comprobada |
| Cancelado | Cancelación previa al envío o cancelación del Shell con los originales íntegros |
| Parcial | Directorio original localizado en Papelera, origen ausente y contenido demostrablemente incompleto o diferente |
| Ambiguo | Evidencia insuficiente o contradictoria, acceso incierto o finalización desconocida |

El intento se guarda antes del Shell. La confirmación, la retirada del inventario y la disponibilidad se registran en una transacción. Solo puede resolverse una fila pendiente. Una restauración comprobada genera su propio evento. Se conserva el esquema 9 y los resultados históricos originales. La prueba en un proceso hijo abre la base en solo lectura y comprueba que un resultado confirmado sintético y su retirada persistieron después de cerrar la conexión del escritor.

## Pruebas y límites

Pasaron 55 pruebas Rust y 15 Node, TypeScript, Vite, Clippy y la compilación x64. Edge recorrió cuatro combinaciones de resolución y escalado con IPC ficticio. Las regresiones incluyen migración v8, reintentos, cancelación, protección, fechas con encargos activos, archivos abiertos, modificación posterior, sustitución previa, exclusión de operaciones simultáneas, Unicode y rutas largas. Se probaron combinaciones de código, destino, origen y testigo, así como un vector SHA-256 conocido.

Se intentó el ensayo nativo en esta sesión. El proceso tenía integridad 0x1000. Windows denegó leer UserSyncRoots (5) y el catálogo alternativo (0x80070005) antes de llegar al Shell. El original y el testigo se comprobaron intactos. La prueba de junction falló durante la creación por acceso denegado. La de symlink devolvió 1314 por falta de privilegio. Estos fallos no prueban el comportamiento con un enlace real ya creado. Las comprobaciones de atributos reparse permanecen activas.

Para repetir ambos casos, abre PowerShell desde **codigo** en una sesión de laboratorio Windows 11 que ya pueda crear esos enlaces. Cada prueba crea ambos extremos en una carpeta temporal ficticia.

~~~powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml junction_is_never_followed -- --nocapture
cargo test --locked --manifest-path src-tauri/Cargo.toml inventory_skips_directory_symlink -- --ignored --nocapture
~~~

Sigue pendiente demostrar la exclusión de una sustitución hostil durante la llamada exacta al Shell, la interrupción real durante el traslado y los enlaces nativos anteriores. Mantener el reciclaje fuera de los espacios reales de clientes.

[Contrato de ITransferSource::RecycleItem](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itransfersource-recycleitem).

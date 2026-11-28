# PoC 0.4.5 · Aceptación de almacenamiento en Windows 11

El procedimiento de envío y restauración de esta página corresponde a la compilación 0.4.5. La rama de desarrollo adopta la limpieza asistida. [PoC 0.4.6 experimental](poc-0.4.6.md).

**Estado de la entrega.** Compilación de laboratorio. La aceptación del envío y la restauración en esta versión sigue pendiente. La cuenta de ejecución de las pruebas carece de acceso al catálogo de sincronización de Windows. La PoC 0.4.4 sigue siendo el punto de partida publicado, en `911fec7700795f71a862315fa5c1935d3a44f6bf`.

## Validación manual

1. Extrae todo el ZIP. Abre **Validar-Seguridad-Almacenamiento.cmd** con tu cuenta habitual. El primer diálogo muestra el resultado por escenario y la ubicación de **seguridad.txt**. Cada ensayo usa un directorio temporal nuevo.
2. El lanzador ofrece abrir la ventana de laboratorio. Pulsa **S**. Esta ventana se puede usar sin abrir un espacio de cliente ni importar una base. También existe el acceso **Archivos → Laboratorio de limpieza supervisada**.
3. Pulsa **Preparar laboratorio ficticio** y **Analizar muestras**. Busca el único botón de selección junto a **Encargo terminado**. Comprueba que quedan fuera el vecino pendiente con revisión compartida, el encargo protegido, el derivado abierto, los recursos permanentes, la carpeta desconocida y el material modificado. Si el análisis es incompleto, lee el motivo y conserva el informe.
4. Selecciona la muestra, comprueba el nombre, ruta, tamaño y fecha, y pulsa **Comprobar y confirmar envío a Papelera**. En el diálogo nativo, **No** registra la cancelación. Para el ensayo positivo, comprueba los datos de la muestra y pulsa **Sí**. La entrega y su verificación son datos de prueba preparados por Rust. Existe una segunda copia de los bytes en **Recursos permanentes**.
5. Cuando Windows abra la Papelera, busca **el nombre completo y único** de la carpeta indicada. Restaura solo esa carpeta. Si Windows comunica una colisión de nombre, cancela la restauración. Pulsa **Aceptar** en el asistente después de que termine el Explorador. El asistente compara identidades, número de archivos, tamaño, bytes y SHA-256. El resultado satisfactorio contiene **Envío y restauración comprobados**.
6. Revisa **Historial del laboratorio**, **Entrega histórica de la muestra** y la ubicación del informe **resultado-*.txt**. El historial debe conservar un envío confirmado y una restauración comprobada. La disponibilidad vuelve a disponible. Un ensayo ya confirmado queda bloqueado para otro envío. El acumulado histórico de bytes enviados persiste después de restaurar.
7. Cierra y vuelve a abrir la ventana del laboratorio. Pulsa **Consultar intentos de sesiones anteriores**. La comprobación abre las bases de los ensayos de esta versión en solo lectura, revisa el historial y compara origen y testigo con los valores iniciales. Un intento pendiente, ambiguo o parcial permanece identificado como tal. Ante incertidumbre, conserva el directorio de ensayo y sus informes.

Comparte **seguridad.txt** y el **resultado-*.txt** del ensayo para registrar la aceptación. Los informes comparten nombres ficticios, estados, códigos y huellas. Las rutas que muestra la ventana sirven para localizar los informes en el equipo. Se mantienen los laboratorios temporales para permitir la inspección posterior.

## Aislamiento, evidencia y persistencia

La sesión reside en Rust y crea un directorio nuevo bajo `%TEMP%\CreativeWorkspace-Laboratorios-045`, con SQLite propia. El modo independiente registra únicamente los comandos del laboratorio y el acceso a la Papelera. Desde la ventana normal se usa la misma sesión aislada. El frontend envía el ID de inventario y la fecha del análisis. La única carpeta que el adaptador puede recibir proviene del fixture generado por el backend. Una ruta del formulario, un ID del espacio normal o una solicitud con varios elementos carecen de autoridad para mover archivos.

Cada archivo de prueba tiene una identidad de volumen y archivo. Antes del traslado se verifica el contenido, la elegibilidad actual, la raíz física, los proveedores de sincronización, las protecciones y el testigo. Para acreditar recuperabilidad se exige la copia independiente, con identidad única y bytes comprobados, además de la entrega verificada. La copia y el testigo permanecen abiertos contra escrituras durante el traslado. El enlace ficticio de la entrega se conserva como dato histórico. El flujo no requiere acceso a un proveedor externo.

La reserva del intento se confirma en SQLite antes del Shell. Dos conexiones que compiten por el mismo encargo pueden obtener como máximo una reserva. El resultado y la retirada confirmada se escriben dentro de la misma transacción. Un fallo al confirmar deja el intento pendiente. Se conservan las clasificaciones R3 y se admite `0x00270008` únicamente con la evidencia física del destino, la ausencia de la entrada original y la integridad del vecino. Un enlace colgante en el nombre histórico sigue contando como entrada presente. Si se interrumpe el diálogo de restauración, la consulta posterior muestra la evidencia actual y conserva el último estado registrado.

La base de los espacios existentes conserva el esquema 10. La tabla adicional de identidades y la huella de los datos administrativos existen únicamente en la base nueva del ensayo. Se comparan las identidades y datos de cliente, encargos, scope, relaciones, revisiones, entregas y verificaciones. Los campos de observación de disponibilidad se actualizan por separado.

La ocupación lógica procede del recorrido de la raíz. Las sumas candidatas y seleccionadas excluyen contenedores. El histórico de envíos suma los bytes de las operaciones confirmadas. La liberación de capacidad física figura **Sin medición**.

## Resultados

| Comprobación | Evidencia de esta compilación |
| --- | --- |
| Node, TypeScript, Vite, Clippy y Tauri x64 | 15 pruebas Node aprobadas. TypeScript, Vite, Clippy con avisos como errores y compilación de producción x64 correctos. |
| Rust y SQLite | 67 aprobadas, 1 fallida al crear la junction y 5 omitidas en la invocación general, incluidos auxiliares que otras pruebas ejecutan como procesos hijos. |
| Navegación y laboratorio | Tres recorridos de Chromium con IPC ficticio, cada uno a cuatro combinaciones de resolución y escala. Se mantuvieron los diez recorridos de ida y vuelta de la incidencia #1 por configuración. Se probó la selección única y el bloqueo de un segundo envío tras una respuesta ambigua. |
| Cambios de contenido y bloqueos | El escáner detectó bytes distintos con igual tamaño y fecha aparente. Se comprobó la exclusión de un archivo abierto y el bloqueo del renombrado del padre por otro hilo mientras estaba fijado. |
| Concurrencia e interrupción | Dos conexiones independientes compitieron por una reserva. Procesos hijos terminaron de forma abrupta antes del traslado representado, con una pieza apartada, con la carpeta apartada y durante la escritura del resultado. SQLite conservó el intento pendiente. Se comprobaron los bytes del testigo al reabrir. Los traslados representados usaron renombrados dentro del ensayo. |
| Recuperación, recursos y medición | Copia independiente modificada, falta de verificación correspondiente, múltiples ciclos, vecinos activos, protección heredada, rutas ausentes, totales sin duplicación y migraciones históricas cubiertos por pruebas con datos ficticios. |
| Junction NTFS | Windows devolvió 5, acceso denegado, al preparar el fixture. Se intentó también en un segundo directorio temporal. La prueba estricta de Rust permanece fallida en este entorno. |
| Symlinks de directorio y archivo | Windows devolvió 1314 al crearlos. El control con un enlace nativo ya instalado sigue pendiente. Los atributos reparse se probaron además por separado. |
| Sincronización | Se rechazó el marcador ficticio. La consulta real de UserSyncRoots devolvió Win32 5 y el catálogo alternativo devolvió HRESULT 0x80070005. |
| Papelera y restauración | Sin envío real en esta ejecución. Hace falta un ensayo interactivo positivo de la 0.4.5 y la comprobación de los archivos restaurados en Windows 11. |

El asistente usa una junction NTFS real y las funciones de symlink de Windows cuando el equipo permite crearlas. Primero mide una entrada ordinaria y la aparta dentro del laboratorio. Sustituye su nombre por el enlace al testigo ficticio situado fuera de la carpeta evaluada. Para aprobar exige que el destino se omita, que falte la huella de autorización y que el testigo mantenga su contenido. Un error al crear el enlace figura por separado. Usar un volumen local compatible con junctions y una cuenta de pruebas que ya tenga permiso para crear symlinks. Un escenario bloqueado queda pendiente.

## Límite para una fase piloto

El adaptador R3 mantiene las fijaciones de los antecesores y el handle de identidad del origen. Libera el bloqueo de renombrado de la hoja inmediatamente antes de que el Shell la traslade. La validación posterior puede detectar una discrepancia. Todavía no se ha demostrado la exclusión de un cambio de identidad durante el intervalo exacto de la llamada a `ITransferSource::RecycleItem`. Tampoco se ha provocado una interrupción de un traslado real dentro de Windows Shell. La prueba de interrupción de procesos cubre la aplicación y SQLite con efectos físicos simulados.

Mantener los espacios reales en simulación. Antes de un piloto hacen falta los ensayos nativos de enlaces, un ciclo confirmado de envío y restauración, evidencia de exclusión de sustituciones durante la llamada al Shell y un procedimiento aceptado de reconciliación después de una interrupción real. La revisión posterior en esta versión es de solo lectura y nunca reintenta un traslado.

[Contrato de RecycleItem](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itransfersource-recycleitem) · [Compartición de handles de Windows](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew)

# PoC 0.4.0 · Archivos y almacenamiento

## Uso y alcance

Desde un espacio ficticio, abre **Archivos → Analizar carpetas**. La lista reúne las carpetas directas del cliente, los hijos de sus carpetas de fecha, las rutas de encargos y revisiones y las rutas medidas anteriormente. Los subdirectorios interiores contribuyen al tamaño de su carpeta. Las carpetas de fecha muestran el tamaño del árbol entero, y quedan fuera de las sumas de candidatas y seleccionadas. Un archivo suelto en la raíz del cliente queda fuera del inventario de carpetas.

El escaneo usa un trabajador nativo y admite cancelación entre entradas o mediciones. Un acceso al sistema operativo ya iniciado puede tardar en regresar. Las filas se guardan juntas al terminar. La protección se guarda al pulsar el botón. La selección de la simulación dura solo en la vista actual y exige un análisis durante esa visita.

## Cómo leer una propuesta

| Situación | Resultado de la evaluación |
| --- | --- |
| Encargo finalizado con política de revisión, entrega vigente verificada y carpeta ordinaria sin cambios detectados después | Candidata para simulación |
| Producción abierta, nueva revisión pendiente o solo entrega histórica | Fuera de la selección |
| Cierre freelance sin petición de verificación | Se respeta el cierre administrativo. Para simular se necesita una fecha de comprobación manual de los materiales. Una entrega directa admite verificación sin URL. |
| Carpeta desconocida, de fecha, compartida entre encargos o con rutas vinculadas anidadas | Fuera de la selección |
| Carpeta reutilizada por varios ciclos | Requiere revisar qué materiales pertenecen a cada ciclo |
| Recurso permanente protegido o solapamiento con él | Bloqueada |
| Ruta ausente, inaccesible o medición parcial | Conserva la observación y cualquier medición previa disponible |
| Sincronización detectada o Windows impide verificar sus ubicaciones | Bloqueada para selección |

Una propuesta expresa lo observado en un momento determinado. Dos pasadas comparan identidad NTFS, ruta, atributos, fechas y tamaños mediante una huella de metadatos. Los contenidos no se abren para lectura de bytes. Las marcas de creación y última escritura ayudan a detectar cambios posteriores a la verificación. Estos controles no demuestran igualdad de contenido con la entrega remota. Las herramientas que conservan marcas temporales y los proveedores privados sin registro o marcadores reconocibles requieren revisión humana.

El tamaño es lógico. Una medida parcial muestra los archivos contabilizados y las omisiones. Si desaparece la ruta, la interfaz conserva el momento de la medición separado del de la comprobación de ausencia. Solo una operación intencional registrada podrá establecer una fecha de retirada. El simulador nunca suma contenedores de fecha ni registra espacio liberado.

## Compatibilidad

La activación de workspace-v7.sqlite3 toma una instantánea de la base anterior, aplica las migraciones en una transacción y comprueba integridad, claves y recuentos antes de activar el destino. El esquema 7 añade la tabla de inventario. Los IDs de cliente, rutas, encargos, revisiones, entregas y verificaciones mantienen sus valores. La protección del inventario y la política del encargo son decisiones independientes y cualquiera de ellas puede bloquear la candidatura.

## Aceptación en Windows con datos ficticios

1. Crea tres encargos en la misma fecha. Coloca archivos de tamaños conocidos. Finaliza dos encargos, selecciona la política de revisión y verifica manualmente una entrega de cada uno después de preparar los archivos.
2. Analiza. Compara bytes exactos, número de archivos y fecha. Selecciona los dos encargos. Comprueba que el total seleccionado coincide con la suma individual y que el espacio liberado indica 0 B.
3. Protege la carpeta de fecha. Confirma que sus hijos desaparecen de las propuestas y que el disco conserva todos los materiales. Desprotege el contenedor y registra una revisión en uno de los encargos. Su entrega histórica debe seguir accesible.
4. Con la aplicación cerrada, renombra manualmente una carpeta ficticia. Reabre y analiza. Comprueba la ruta histórica, el tamaño anterior, la fecha de medición y el acceso a entregas. El nuevo nombre puede aparecer como carpeta desconocida.
5. Con muchas entradas ficticias, cancela antes de concluir. Reabre el espacio y comprueba que la última medición completada sigue disponible. Repite con un archivo abierto en exclusiva y verifica el motivo de omisión.
6. Ejecuta `cargo test --locked --manifest-path src-tauri/Cargo.toml junction_is_never_followed -- --nocapture` en un Windows que permita crear una junction entre los dos directorios temporales de la prueba. El contador esperado es cero archivos, cero bytes y una omisión. La prueba informa error si Windows rechaza la preparación.
7. Repite la comprobación de sincronización en un perfil de prueba con proveedor registrado, archivos solo en línea y permisos normales. Confirma que no se descargan ni se seleccionan materiales. El análisis excluye puntos de reanálisis, marcas de archivo remoto y rutas de proveedores conocidas.

## Resultados de esta entrega

- Node ejecutó 15 pruebas, todas aprobadas. TypeScript y Vite completaron la compilación. Clippy pasó con advertencias tratadas como errores.
- Rust aprobó 39 pruebas en Windows, incluidas nueve de esta fase. El auxiliar de reinicio se invoca desde dos procesos durante la prueba de persistencia.
- La prueba de junction se intentó por separado. Windows denegó la creación del vínculo de prueba. No se pudo observar el recorrido de una junction real. Las pruebas de atributos, enlaces duros y archivos bloqueados sí se completaron.
- La prueba con datos ficticios de dos trabajos terminados y uno pendiente obtuvo 69 bytes candidatos (24 + 45), sin sumar la carpeta de fecha. La simulación de interrupción entre pasadas y el reintento tras una cancelación conservaron la medición anterior.
- La prueba nativa ejecutó el inventario sobre un laboratorio temporal con los permisos del proceso. Este entorno restringe la consulta de raíces de sincronización. En ese caso se conservan los tamaños y las carpetas se muestran para revisión. El caso positivo se probó también con una configuración de proveedores controlada y rutas reales de prueba en NTFS.
- Edge ejecutó la interfaz compilada con un adaptador IPC ficticio a 1366×768 (100 % y 125 %) y 1920×1080 (100 % y 150 %). La simulación permitió seleccionar y quitar una carpeta y mantuvo el espacio liberado en cero.
- Tauri compiló el ejecutable Windows x64 en modo release. Quedan pendientes la aceptación interactiva del binario en Windows 11 y los escenarios con un proveedor sincronizado real.

## Propuesta para 0.4.1

Conservar el modo de simulación y añadir pruebas nativas en un Windows con junctions y proveedores registrados. Incorporar una instantánea de los archivos que el usuario verifica, vinculada a la entrega y a su ciclo. Volver a validar esa evidencia al abrir una simulación guardada y mostrar una comparación por archivo cuando cambie el contenido. Evaluar cualquier futuro ejecutor de retirada como una fase independiente.

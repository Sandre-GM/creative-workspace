# Hito C.1 · Notificaciones y copia de rutas

14 de diciembre de 2026 · CW-005, CW-006 y C.1.1 aceptados en laboratorio

El proveedor de toast comparte una cola de hasta cuatro avisos, con cierre manual, descarte de duplicados consecutivos y vencimiento base de 3, 4, 6 u 8 segundos según el tipo. Los mensajes largos reciben tiempo adicional y el vencimiento se pausa al enfocar o situar el puntero sobre la notificación. El área fija inferior derecha usa los tokens White & Gold y respeta el movimiento reducido. Los anuncios se emiten mediante regiones vivas y la aparición del aviso conserva el foco.

Las confirmaciones breves de encargos, scopes, entregas, limpieza, inventario y copia usan la cola global. Los errores recuperables de apertura aparecen en la misma zona. Los errores críticos de inicio y SQLite, las validaciones de formularios y las restricciones de seguridad siguen en su contexto. El recorrido de retirada manual conserva su propio resultado detallado.

La acción **Copiar ruta de la carpeta** se ofrece junto a los accesos de apertura en encargos, historial, fichas, revisiones y Archivos. El comando `folder_path` recibe el cliente y el identificador de un encargo, revisión o fila de inventario. Reutiliza los resolvedores nativos y confirma la ubicación con el handle abierto. Devuelve la ruta absoluta como texto. La interfaz usa `navigator.clipboard.writeText` con el respaldo de copia web que también usan los enlaces. El comando es de lectura y las capacidades de Tauri y el esquema SQLite v13 se conservan. Si falla la revalidación, las acciones correspondientes quedan suspendidas para esa observación.

## Validación en WebView2

La regresión Rust usa únicamente TempDir y comprueba rutas ficticias con espacios y Unicode, pertenencia al cliente, los tres tipos de destino, desaparición y junctions. Los recorridos de navegador utilizan un portapapeles e IPC ficticios. El propietario validó funcionalmente CW-005 y CW-006, incluida la escritura real de WebView2 en el perfil de laboratorio. La prueba desde el instalador operativo queda fuera de esa aceptación.

En Windows, ejecuta `npm.cmd run dev:lab` con un cliente y materiales ficticios. Copia la ruta de una carpeta con espacios y acentos desde tarjeta, lista compacta, ficha y Archivos. Pégala en el Bloc de notas para cotejar el texto completo con la ruta registrada. Comprueba que la acción desaparece para una carpeta limpiada y que una carpeta apartada desde Explorer genera un error recuperable al intentar copiar desde una vista desactualizada.

## Pruebas ejecutadas

- `npm.cmd test` pasó 85 pruebas y `npm.cmd run build` compiló correctamente.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` pasó 104 pruebas, con 0 fallos y 9 casos omitidos en la ejecución ordinaria.
- `node tests/ui-smoke.cjs` y los recorridos `--toast-copy`, `--job-context`, `--cleanup`, `--storage-scan`, `--history`, `--related`, `--memberships` y `--supervised` pasaron 48 configuraciones de ventana en Edge. El recorrido de C.1 cubre los cuatro niveles de aviso, vencimiento, cierre, límite, duplicados, foco, desplazamiento, copia exacta, respaldo, denegación y disponibilidad.

## Ajuste visual C.1.1

La lista compacta usa consultas CSS sobre el ancho de su columna de acciones. A partir de 430 px muestra los textos de apertura de carpeta y enlace. Entre 230 y 429 px conserva el texto de apertura de carpeta. Por debajo de 230 px usa iconos para ambas acciones. Copiar mantiene su icono y los controles conservan nombre accesible y tooltip. Si la fila queda por debajo del espacio necesario para los tres controles, las acciones pueden pasar a otra línea sin dividir las etiquetas. El propietario aceptó el ajuste en laboratorio.

Pasaron 85 pruebas de npm, la compilación y 16 configuraciones de Edge con IPC ficticio entre `--toast-copy` y `--job-context`. Se comprobaron QHD, Full HD al 100 % y 125 %, ventanas de 1280 y 960 px y resoluciones inferiores. El recorrido midió las acciones a 440, 300, 140 y 76 px y verificó el tooltip de apertura.

## Cierre funcional del Hito C

14 de diciembre de 2026. El propietario ratific? CW-005 y CW-006 y las acciones responsivas de C.1.1. La prueba de copia utiliz? el portapapeles real de WebView2 del laboratorio.

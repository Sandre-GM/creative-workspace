# Creative Workspace 0.3.2 · Informe de validación

## Arranque y conservación de datos

La captura anterior documenta un error de Windows 32 al activar un archivo temporal. La versión 0.3.1 ya incluía un ajuste de compartición del directorio de datos. No se reprodujo la secuencia exacta del equipo del usuario. En el código anterior se identificó además un fallo recuperable de presentación: si la consulta inicial de clientes fallaba, el frontend daba la carga por terminada y no ofrecía reintento.

Ahora la interfaz muestra la preparación y espera la confirmación nativa y la lectura de clientes. Si cualquiera falla, muestra el error y permite reintentar desde la misma ventana. La preparación se serializa dentro del proceso y se ejecuta fuera del hilo de la interfaz. La aplicación detecta primero la base de 0.3/0.3.1 y luego la de 0.1/0.2. Una restauración manual usa el mismo procedimiento.

Para migrar, Rust abre el origen en modo lectura, toma una instantánea consistente mediante SQLite y conserva un respaldo independiente. Aplica el cambio de esquema en una transacción sobre una copia temporal. Comprueba integridad, claves foráneas, consultas de espacios y encargos y recuentos de las tablas originales antes de activar la copia sin reemplazo. Los siguientes arranques validan la base activa. Si esta existe pero está dañada, se informa el error. Las conexiones operativas requieren un archivo existente.

## Ficha, historial y lecturas de estado

**Ver ficha** abre el encargo seleccionado y conserva la búsqueda para el regreso. Resumen permite cambiar producción. Revisiones y Entregas mantienen sus historiales y abren formularios a petición. Archivos permite comprobar disponibilidad, ver la ruta histórica, medir tamaño y decidir conservación. El encabezado enlaza a la carpeta registrada y a la entrega más reciente que contiene un enlace.

Lista y ficha comparten la consulta de estados por cliente. El indicador de entrega corresponde a la última fecha de entrega, con el ID como desempate. Las verificaciones anteriores siguen en su historial. Al entrar en la ficha o actualizar manualmente se guarda la última observación de la ruta original y su hora. Una ruta ausente, una imposibilidad de inspección y un encargo sin carpeta tienen estados distintos.

La migración convierte «trabajo finalizado» a Finalizado y los demás encargos a Pendiente. Conservación toma la única marca existente, deja pendiente la decisión si había cero marcas o muestra conflicto si había varias. Las columnas anteriores conservan las opciones históricas de conservación. Una elección explícita actualiza la política vigente. No hay operaciones de limpieza.

## Pruebas ejecutadas con datos ficticios

| Verificación | Resultado |
| --- | --- |
| Node | 10 pruebas aprobadas sobre presentación, analizador, relaciones y persistencia. |
| Rust en Windows | 26 aprobadas. Incluye migraciones 0.1/0.2/0.3, bloqueo exclusivo seguido de reintento, origen intacto, respaldo anterior legible, conflicto histórico, aislamiento, persistencia de indicadores, disponibilidad y reinicio en dos procesos. El auxiliar de reinicio se invoca desde su prueba principal. |
| Win32 mediante Python | 1 prueba aprobada de protección del directorio durante la creación de hijos y conservación de bytes. |
| TypeScript, Vite, Clippy y Tauri | Comprobación de tipos, frontend de producción, Clippy con advertencias como errores y ejecutable release x64. |
| Interfaz compilada en Edge | Cuatro escenarios con IPC simulado. Error inicial, reintento, búsqueda sin solapamiento, navegación, independencia de formularios, cambio de producción, alta y verificación de entrega, disponibilidad y regreso con indicadores actualizados. |

| Resolución objetivo | Escala simulada | Área de contenido medida en píxeles CSS |
| --- | --- | --- |
| 1366 × 768 | 100 % | 1342 × 676 |
| 1366 × 768 | 125 % | 1070 × 523 |
| 1920 × 1080 | 100 % | 1896 × 988 |
| 1920 × 1080 | 150 % | 1256 × 628 |

Los cuatro escenarios verifican que el documento cabe horizontalmente y que el campo de búsqueda queda debajo de su etiqueta. La prueba de interfaz usa el frontend distribuido con un adaptador de datos ficticio. La suite Rust usa los servicios de producción y bases SQLite independientes.

## Reproducción y aceptación en Windows 11

Desde un checkout de esta versión, ejecuta los comandos de [instalación](instalacion.md). Tras compilar el frontend, ejecuta `node tests/ui-smoke.cjs`. Usa Edge instalado en su ruta habitual o indica otro ejecutable Chromium mediante `CW_BROWSER`.

1. En un perfil de prueba con espacios ficticios de 0.3.1, cierra la versión anterior, extrae el ZIP y abre `bin/CreativeWorkspace.exe`. Elige **Continuar con mis espacios**. Comprueba un cliente, encargo, revisión y entrega conocidos.
2. Registra una entrega directa sin enlace y verifica manualmente otra. Cambia la producción y la política de conservación. Regresa a la lista y vuelve a abrir la aplicación para comprobar los indicadores y el historial.
3. En Archivos, actualiza la disponibilidad y comprueba la hora. Prueba el selector de respaldos, el Explorador y el enlace de demostración desde la ventana nativa.
4. Recorre la ficha con Tab, Mayús+Tab, Enter y Espacio en las dos resoluciones. Comprueba el foco y los menús nativos con la escala real de Windows. Esta aceptación interactiva con WebView2 queda pendiente. Las pruebas de junctions se mantienen para la fase de limpieza.

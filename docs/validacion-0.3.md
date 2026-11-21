# Validación de Creative Workspace 0.3

## Corrección de inicio 0.3.1

Se reprodujo el error 32 de Windows al activar la base migrada con los mismos directorios abiertos que en el arranque. El directorio de datos de la aplicación permite ahora renombrar la copia temporal validada. Las carpetas del laboratorio conservan su modo de apertura anterior. La prueba de restauración mantiene abiertos ambos directorios, comprueba la activación, la reapertura y la igualdad byte a byte de la base de origen.

Para retomar la 0.2, abre el ejecutable 0.3.1 y pulsa **Sí**. La opción **No** abre un selector de respaldo local para quien prefiera otra copia de su base SQLite.

## Resultados ejecutados

| Caso | Resultado |
| --- | --- |
| Varias entregas e historial | Dos entregas permanecen separadas. Reintentar el mismo envío mantiene su ID. Otra entrega conserva la fecha, observaciones y verificación de la primera. |
| Freelance sin enlace | Entrega directa persistida con URL nula. Abrir enlace por su ID devuelve que no hay enlace disponible. |
| Estados independientes | Finalizar un trabajo no genera una entrega. Registrar una entrega no la verifica. La confirmación humana guarda hora y nota, y rechaza una segunda confirmación que sustituya la primera. |
| Conservación | Las tres decisiones coexisten y cambiar un campo conserva las demás. |
| Ruta inaccesible | En un temporal, al faltar la carpeta original siguen visibles la ruta histórica, el encargo y sus entregas. |
| Recuperación | Tras consultar la entrega anterior se registra otra revisión y se vincula una carpeta existente del mismo cliente. Una entrega posterior referencia esa revisión. Un archivo testigo conserva sus bytes. |
| Aislamiento | Se rechazan revisiones de otros encargos o clientes, lecturas de fichas ajenas, verificaciones y aperturas de enlaces por IDs mezclados y rutas externas a la raíz seleccionada. |
| Migraciones | Se probó la actualización de base v1, la restauración de una instantánea v2, la materialización de revisiones de scope y la repetición del inicio. Se compararon los bytes de la fuente v2 antes y después. Una fuente inválida no activó una base parcial. |
| Reinicio | Un proceso nativo independiente migró y escribió los datos, terminó y otro proceso recuperó scopes, revisiones, relación con el encargo, dos entregas, verificación y conservación del mismo archivo SQLite. |
| Enlaces | Se aceptó el enlace HTTPS ficticio, se rechazaron esquemas no permitidos, credenciales explícitas y una fecha civil imposible. Abrir consulta la URL almacenada por cliente, encargo y entrega. |

Node ejecutó 10 pruebas correctamente. Rust ejecutó 22 pruebas correctamente. El auxiliar de reinicio se invoca en dos procesos secundarios y figura como ignorado en el proceso principal. La prueba heredada de junctions se excluyó expresamente para esta fase. Clippy terminó con advertencias tratadas como errores. TypeScript, Vite y Tauri produjeron el ejecutable release de Windows x64.

## Aceptación de escritorio pendiente

1. Con la 0.2 cerrada y solo datos ficticios, abre el ejecutable 0.3. Prueba la elección de fuente en un perfil de prueba. Comprueba que el encargo y la revisión de scope anteriores aparecen por separado en el selector de entrega.
2. Registra dos entregas. En una usa Entrega directa sin enlace. En otra utiliza una URL HTTPS pública de demostración. Abre el enlace desde la ficha y verifica manualmente solo la entrega cuyos materiales comprobaste.
3. Marca las tres decisiones de conservación. En una revisión nueva elige una carpeta ficticia existente dentro de la raíz del cliente. Abre esa carpeta en el Explorador.
4. Cierra la ventana por completo y vuelve a abrir el mismo ejecutable. Confirma que se conservan el estado del trabajo, todas las entregas, la verificación, la revisión, sus rutas y el scope anterior.

El reinicio automatizado ejercita los servicios nativos y SQLite. La aceptación con la ventana Tauri, el selector nativo y el navegador predeterminado debe comprobarse en una sesión interactiva de Windows.

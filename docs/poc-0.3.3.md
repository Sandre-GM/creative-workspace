# Creative Workspace 0.3.3 · Organización de encargos

## Uso

Cierra la versión anterior, extrae el ZIP y abre `bin/CreativeWorkspace.exe` en Windows x64 con WebView2. En el primer inicio elige **Continuar con mis espacios** para convertir una copia de los datos anteriores. El origen preferido es la base v4 de la 0.3.2. El respaldo automático y la validación de integridad preceden a la activación de `workspace-v5.sqlite3`. Las versiones previas y la nueva utilizan bases independientes después de migrar.

## Comportamiento

- Activos incluye encargos vigentes con producción incompleta, sin entrega o con al menos una entrega pendiente de verificación, incluso cuando se verificó una entrega posterior. Finalizados requiere producción finalizada y todas las entregas verificadas. Todos incluye registros archivados y retirados. Los filtros se combinan dentro de la vista elegida.
- Fecha corresponde al día de registro del encargo. Disponibilidad refleja la última comprobación. «Sin copia local» incluye carpeta sin vínculo y ruta registrada no encontrada. Las rutas sin comprobar o inaccesibles tienen su propio filtro. La marca de futura limpieza solo clasifica encargos.
- El enlace rápido abre la entrega con URL más reciente por fecha e ID. Las demás permanecen en Entregas. Se valida de nuevo el enlace registrado al abrirlo. La carpeta original se comprueba al consultar la ficha y desde Archivos, donde sigue disponible la medición de tamaño.
- Un cambio administrativo de título conserva la carpeta, incluso si su creación física estaba pendiente. La prioridad histórica de cada elemento de scope sigue disponible al modificar la prioridad actual del encargo. Retirar por error requiere un registro sin vínculos de scopes, revisiones ni entregas. Archivar conserva relaciones y ambas acciones admiten restauración.
- Un scope nuevo admite vincular un trabajo existente con o sin revisión. En un scope anterior es posible incorporar un encargo existente o crear uno manualmente. Se conserva texto y orden original, se fecha el alta y se evita una segunda asociación del mismo encargo. La escritura de datos es transaccional y una revisión reutiliza su vínculo de trabajo.
- El validador anterior acepta el texto literal «nuevo encargo». Se reprodujo el rechazo de «nuevo encargo » con un espacio exterior. El alta directa ahora recorta espacios exteriores antes de validar el componente. Controles, rutas, nombres reservados y puntos finales se siguen rechazando con mensajes específicos. No se pudo identificar la entrada exacta de la sesión reportada.

## Verificaciones

Se ejecutaron 13 pruebas Node y 29 pruebas Rust. El auxiliar de reinicio Rust se ejecuta en dos procesos secundarios desde la prueba principal. Se excluyó la prueba heredada de junctions de acuerdo con el alcance del laboratorio. También pasó la prueba Win32 de conservación de bytes y handles. TypeScript, Vite, Clippy con advertencias como errores y Tauri release x64 forman parte de la validación.

Los filtros se probaron con 600 encargos y combinaciones de búsqueda, fecha, scope, producción, entrega, disponibilidad y futura limpieza. En Edge se ejercitó el frontend con datos ficticios, paginación de 24 filas, alternancia de presentación, navegación y actualizaciones de estado. Resoluciones objetivo de 1366 × 768 al 100 % y 125 %, y 1920 × 1080 al 100 % y 150 %. El adaptador de interfaz es simulado. La suite Rust usa SQLite y carpetas temporales reales, incluyendo edición antes de crear la carpeta, protección de vínculos, restauración, migración desde v4 y aislamiento entre clientes.

## Aceptación en Windows 11

1. Con un cliente ficticio, registra «nuevo encargo», cambia su título y prioridad. Abre la carpeta y confirma que conserva su nombre inicial.
2. Finaliza la producción. Comprueba que aparece en Activos antes de entregar y después de entregar hasta verificar todos los destinos. Selecciona Todos para consultar también los archivados.
3. Con dos entregas, registra URL únicamente en la más antigua. Comprueba que Abrir entrega usa esa URL y que la ficha mantiene ambas entregas.
4. Añade un encargo a un scope histórico, con y sin revisión en distintos encargos. Reabre la aplicación y comprueba texto original, fecha e identidad. Archiva y restaura el encargo relacionado. Intenta retirarlo y comprueba el aviso. Retira un encargo de prueba sin vínculos y recupéralo desde Todos.
5. En una ruta ficticia ausente, comprueba la disponibilidad desde Archivos y el acceso de recuperación cuando exista enlace. Recorre tarjeta y lista con teclado usando la escala habitual del escritorio.

Pendientes de aceptación manual: WebView2, selector nativo, apertura real de un enlace y Explorador desde este ejecutable. La paginación limita el número de tarjetas y filas en pantalla. El filtrado aún carga los resúmenes del cliente en memoria. No se midió el rendimiento con decenas de miles de encargos.

## Repetir las pruebas

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
node tests/ui-smoke.cjs
cargo test --manifest-path src-tauri/Cargo.toml --locked -- --skip junction_is_never_followed
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --locked -- -D warnings
npm.cmd run tauri -- build --no-bundle
```

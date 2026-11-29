# PoC 0.5-E2 · Asociaciones de encargos y scopes

El esquema 11 conserva cada periodo en `scope_memberships`. Un encargo puede tener varios scopes vigentes. El índice único parcial admite un solo periodo abierto por cliente, encargo y scope. Cada posición del brief conserva su identidad mediante `scope_item_memberships`. Un periodo administrativo puede tener cero posiciones. Las solicitudes confirmadas quedan en `scope_membership_requests`.

## Actualización y retorno

El arranque selecciona `workspace-v11.sqlite3`. Un destino existente debe superar las comprobaciones de versión e integridad. Para importar, el origen se mantiene protegido contra escritores hasta activar el destino. Windows puede negar el acceso de escritura al archivo. Cuando otra conexión impide adquirir esa protección se requiere una reserva SQLite con `BEGIN IMMEDIATE`. Si existe un escritor activo y no puede adquirirse el bloqueo, el arranque informa del fallo. Cerrar el escritor permite reintentar.

Se genera un respaldo mediante `VACUUM INTO`, se comprueba su integridad y sus claves foráneas y se migra una copia temporal. Para v10 se cotejan los registros de las tablas anteriores, las posiciones y los triples de asociaciones antes de publicar el destino con `persist_noclobber`. Si falla la actualización se conserva el origen. Si el respaldo ya se validó y guardó, también queda disponible para recuperación. Un destino ocupado o inválido requiere resolver el conflicto antes de activar la nueva base.

Cada triple existente en v10 inicia un periodo, también para encargos archivados o retirados. Se toma la fecha documental más temprana. Si procede de la creación del scope, el periodo lleva `inferred=true`. Las fechas de incorporación explícitas se conservan. Las posiciones y fechas originales siguen disponibles en el historial documental.

Para volver a la versión anterior se necesita su base v10 conservada. Los cambios registrados en v11 quedan en su propio archivo. Usar ambas versiones tras la migración produciría dos historiales divergentes y ambas aplicaciones podrían acceder a las mismas carpetas físicas. El retorno no incluye fusión de historiales.

## Contrato para E3

- `list_scope_memberships({client, job})` devuelve los periodos en orden de ID. Con un ID de encargo limita la consulta a ese encargo del cliente. Con `job: null` devuelve todos los periodos del cliente. Campos: `id`, `job`, `scope`, `started_at`, `ended_at`, `provenance` e `inferred`. Un fin nulo indica vigencia.
- `edit_scope_membership({client, job, token, edit})` acepta `{operation: "associate", destination}`, `{operation: "unlink", expected}` o `{operation: "change", expected, destination}`. `destination` es un ID de scope y `expected` es el ID del periodo abierto. Una reincorporación usa `associate` con un token nuevo. Las operaciones devuelven `{closed, opened}` con IDs de periodo o valores nulos.
- Generar un UUID por intención de edición y conservarlo durante reintentos. Un reintento idéntico recupera el recibo original, incluso después de una retirada. Reutilizar el token con otro contenido produce error. Un destino ya vigente, un periodo obsoleto, un cruce de clientes o una edición nueva sobre un encargo archivado o retirado rechazan la transacción completa.
- `jobs.scopes` contiene los IDs vigentes. `list_scopes` conserva todos los elementos documentales y añade `position` y `membership_id` a cada uno. El campo `active_job_count` del scope cuenta encargos con periodo abierto, incluidos los archivados o retirados que conserven ese vínculo. Un filtro de papelera debe aplicarse por separado.
- E3 debe enlazar elementos y periodos por ID, mostrar también los periodos administrativos que carezcan de elemento y distinguir periodos cerrados al buscar o contar. En `historyGroups.ts` debe eliminarse la unión indiscriminada de elementos históricos con `jobs.scopes`. La ficha podrá cargar los periodos bajo demanda y refrescar las proyecciones tras confirmar una edición.
- Los comandos de guardado y alta conservan sus tokens originales. El antiguo `append_scope` carece de token y sigue rechazando un par que ya tenga historia. Para reasociar se usa el nuevo comando. La operación documental de revisión conserva su disparador y sus efectos de producción.

E2 entrega el backend para pruebas de ingeniería. La gestión de asociaciones en uso habitual depende de la integración de la ficha, el historial y los filtros en E3.

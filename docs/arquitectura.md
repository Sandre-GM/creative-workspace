# Arquitectura y decisiones · 0.2

## Persistencia y migración
La fuente administrativa es SQLite, en el directorio de datos local de Tauri. La conexión exige claves foráneas y espera hasta cinco segundos por bloqueos. store::init obtiene una transacción IMMEDIATE antes de consultar user_version. Una instalación nueva aplica el esquema inicial y la migración dentro de la misma transacción. Una instalación v1 aplica solo v2.sql. Una versión superior se rechaza.

Se conservan IDs, cliente, título, fecha, estado y detalle de cada fila antigua. En encargos ready, folder recibe el nombre previamente vinculado. Un registro pendiente o con error conserva sus metadatos y podrá solicitar una carpeta exclusiva mediante Reintentar. La migración opera exclusivamente en SQLite.

## Identidad de los scopes
clients tiene muchos jobs y scopes. scope_items guarda posición, título congelado, prioridad, clase y claves de scope y encargo. Dos claves foráneas compuestas exigen coincidencia de cliente a nivel de SQLite. Cada revisión referencia un ID elegido explícitamente. El mismo job puede relacionarse con varios scopes.

El analizador de src/scopeParser.ts produce sugerencias locales. Scopes.tsx conserva el texto original separado de su vista previa. El backend vuelve a validar el lote. Guarda la fecha civil con zona horaria, el texto y las relaciones en una transacción. Una revisión inválida revierte el lote completo, antes de cualquier acceso de escritura al disco. Un token por envío permite reintentos concurrentes del mismo borrador y detecta reutilización con contenido distinto.

## NTFS, colisiones y fallos
provision.rs obtiene un bloqueo de escritura SQLite por encargo mientras asigna la carpeta. Reutiliza solo los directorios de cliente y fecha. Incluye los vínculos reservados en la comprobación aunque hayan desaparecido del disco. La creación exclusiva de la hoja con create_dir y la política de sufijos resuelven colisiones detectadas por Windows. Nunca se escriben contenidos de usuario. Si el proceso cae tras crear un directorio y antes del commit, puede quedar una carpeta huérfana vacía. Un nuevo intento la preserva y busca otro nombre.

La transacción administrativa del scope termina antes de iniciar esa preparación. Un fallo se registra en el encargo y el resto puede continuar. Si el proceso se cierra entre ambos pasos, las filas pendientes admiten reintento desde Encargos. Un encargo sin carpeta permanece administrativo. Una revisión consulta el vínculo existente en modo lectura y muestra aviso si falta. La pantalla usa el estado de la última preparación; abrir o medir comprueba el disco nuevamente.

## Límites de acceso y rendimiento
La UI llama comandos Tauri por identificador. El selector de raíz admite hijos directos y vacíos de Laboratorio con identidad ASCII compatible con v1. El sistema mantiene handles de los directorios activos, inspecciona puntos de reanálisis y excluye compartir escritura y borrado mientras procesa una ruta. Se asume que el usuario controla su perfil y base local.

El guardado de lotes y la medición se ejecutan fuera del hilo de UI. El escaneo suma tamaños lógicos, omite puntos de reanálisis, limita profundidad a 64 y cuenta entradas omitidas. Se admite un escaneo simultáneo por proceso. La búsqueda en la vista previa opera en los encargos ya cargados del cliente activo. El historial se carga por cliente y carece de paginación en esta PoC.

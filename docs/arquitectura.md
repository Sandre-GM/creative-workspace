# Arquitectura y decisiones

## Effic Work 0.6.0 estable

Windows 11 x64, Tauri 2 y WebView2 Evergreen instalado en el equipo. El NSIS usa la identidad de instalación existente y valida el requisito antes de cambiar archivos. El perfil estable conserva `org.creativeworkspace.app` y SQLite v13. El perfil de desarrollo, el laboratorio y la aceptación de actualizaciones conservan bases y perfiles WebView2 separados. La activación de v13 trabaja sobre una copia y conserva v12. La consulta del canal HTTPS es manual en Configuración y la instalación de una versión posterior requiere verificar su firma y su respaldo. [Instalación](instalacion.md) · [Cierre E.5](hito-e-5-cierre.md)

## Distribución privada histórica 0.5.0

Windows 11 x64 usa el identificador Tauri para resolver el directorio local de la aplicación y el perfil WebView2. La configuración predeterminada selecciona `org.creativeworkspace.dev`. La superposición `app.conf.json` selecciona `org.creativeworkspace.app` y exige la característica Cargo `distribution`, release MSVC x64 y el protocolo de activos integrados. `lab.conf.json` selecciona `org.creativeworkspace.lab` y exige `laboratory`. El script de construcción valida la configuración fusionada que recibe Tauri y rechaza combinaciones cruzadas y redirecciones de los directorios. `org.creativeworkspace.poc` queda reservado a las versiones históricas.

Distribución y desarrollo usan el flujo operativo de alta vacía y guardan `Operativo/workspace-v12.sqlite3` dentro de sus respectivos directorios. El laboratorio usa `workspace-v12.sqlite3` y el árbol ficticio `Laboratorio` dentro del suyo. El esquema y las migraciones se mantienen en la versión 12. El instalador administra sus archivos bajo `%LOCALAPPDATA%\Programs\org.creativeworkspace.app`. La base y los materiales tienen ciclos de vida independientes de NSIS. [Rutas y procedimiento de recuperación](instalacion.md).

La plantilla NSIS procede del CLI bloqueado 2.12.6. Su adaptación fija el destino por usuario, identifica la instalación por la clave del bundle, distingue los accesos mediante el sufijo (MVP), omite la detección de MSI por nombre visible y conserva los directorios de datos al desinstalar. El nombre del producto y el icono original se mantienen en el binario. [Plantilla upstream](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.6/crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi).

## Persistencia y migración
La fuente administrativa es SQLite, en el directorio de datos local de Tauri. La conexión exige claves foráneas y espera hasta cinco segundos por bloqueos. store::init obtiene una transacción IMMEDIATE antes de consultar user_version. Una instalación nueva aplica el esquema inicial y la migración dentro de la misma transacción. Una instalación v1 aplica las migraciones pendientes en orden. Una versión superior se rechaza.

Se conservan IDs, cliente, título, fecha, estado y detalle de cada fila antigua. En encargos ready, folder recibe el nombre previamente vinculado. Un registro pendiente o con error conserva sus metadatos y podrá solicitar una carpeta exclusiva mediante Reintentar. La migración opera exclusivamente en SQLite.

## Identidad de los scopes
clients tiene muchos jobs y scopes. scope_items guarda posición, título congelado, prioridad, clase y claves de scope y encargo. Dos claves foráneas compuestas exigen coincidencia de cliente a nivel de SQLite. Cada revisión referencia un ID elegido explícitamente. El mismo job puede relacionarse con varios scopes.

El analizador de src/scopeParser.ts produce sugerencias locales. Scopes.tsx conserva el texto original separado de su vista previa. El backend vuelve a validar el lote. Guarda la fecha civil con zona horaria, el texto y las relaciones en una transacción. Una revisión inválida revierte el lote completo, antes de cualquier acceso de escritura al disco. Un token por envío permite reintentos concurrentes del mismo borrador y detecta reutilización con contenido distinto.

## NTFS, colisiones y fallos
provision.rs obtiene un bloqueo de escritura SQLite por encargo mientras asigna la carpeta. Reutiliza solo los directorios de cliente y fecha. Incluye los vínculos reservados en la comprobación aunque hayan desaparecido del disco. La creación exclusiva de la hoja con create_dir y la política de sufijos resuelven colisiones detectadas por Windows. Nunca se escriben contenidos de usuario. Si el proceso cae tras crear un directorio y antes del commit, puede quedar una carpeta huérfana vacía. Un nuevo intento la preserva y busca otro nombre.

La transacción administrativa del scope termina antes de iniciar esa preparación. Un fallo se registra en el encargo y el resto puede continuar. Si el proceso se cierra entre ambos pasos, las filas pendientes admiten reintento desde Encargos. Un encargo sin carpeta permanece administrativo. Una revisión consulta el vínculo existente en modo lectura y muestra aviso si falta. La pantalla usa el estado de la última preparación; abrir o medir comprueba el disco nuevamente.

## Límites de acceso y rendimiento
La UI llama a los comandos Tauri por identificador. En la compilación operativa, el diálogo nativo autoriza una carpeta vacía en un disco local fijo. El backend comprueba nuevamente la identidad al registrar el espacio y rechaza raíces solapadas con otros espacios o con los datos de la aplicación. El sistema mantiene handles de los directorios activos, inspecciona puntos de reanálisis y excluye compartir escritura y borrado mientras procesa una ruta. Se asume que el usuario controla su perfil y base local.

La compilación con la característica Cargo `laboratory` conserva el selector de hijos directos y vacíos de `Laboratorio`. Los comandos experimentales y sus entradas por línea de comandos se compilan únicamente en esa modalidad.

El guardado de lotes y la medición se ejecutan fuera del hilo de UI. El escaneo suma tamaños lógicos, omite puntos de reanálisis, limita profundidad a 64 y cuenta entradas omitidas. Se admite un escaneo simultáneo por proceso. La búsqueda en la vista previa opera en los encargos ya cargados del cliente activo. El historial se carga por cliente y carece de paginación en esta PoC.

## PoC 0.3 · identidad y estados

Una revisión tiene un ID estable. La migración materializa una fila por elemento histórico de scope de tipo revisión, conservando scope, posición, título, fecha, cliente y encargo. Un trigger aplica la misma regla a scopes nuevos. Una revisión creada en la ficha admite una subcarpeta de trabajo relativa al cliente. Cuando el vínculo es nulo, utiliza la ruta original si existe.

Una entrega siempre tiene una clave de cliente y encargo. Su clave opcional de revisión utiliza la misma pareja, exigida por SQLite. Cada alta obtiene un ID; reintentar el mismo envío reutiliza el registro únicamente si concuerdan los datos. Las confirmaciones manuales tienen una fila única por entrega. Se conserva la primera fecha y nota de verificación. La fecha de entrega es civil; la fecha de confirmación incluye hora y zona local.

Las cuatro decisiones administrativas se actualizan por campo. Marcar una carpeta para futura revisión puede coexistir con protegerla. El escaneo y la ficha vuelven a comprobar accesibilidad; una ruta inaccesible puede representar, entre otros casos, un disco desconectado o falta de permisos.

## Activación de SQLite 0.3

En el primer arranque, upgrade.rs permite elegir el origen. VACUUM INTO genera una instantánea consistente desde una conexión de solo lectura. Las migraciones acumulativas se ejecutan sobre un archivo temporal en el directorio de datos. El proceso comprueba integridad y claves foráneas, sincroniza el archivo y lo activa mediante persist_noclobber. Una restauración fallida conserva la base anterior y permite repetir la selección al reiniciar. Solo se migra el contenido administrativo. La base anterior y las carpetas de materiales no se copian entre sí.

## Límites del acceso externo

Los enlaces se guardan en SQLite local y pueden ser privados. La aplicación no guarda credenciales de proveedores ni solicita acceso a sus APIs. El comando de apertura recibe IDs, consulta la entrega en su cliente y valida otra vez el esquema HTTPS y los componentes de autenticación antes de delegar la apertura a Windows. Los permisos del destinatario y los materiales disponibles se comprueban manualmente.

## Esquema 4 y activación en 0.3.2

El arranque, la política de conservación, la lectura común de indicadores y el tratamiento de registros anteriores se describen en el [informe de 0.3.2](poc-0.3.2.md).

## Esquema 5

La migración usa una copia nueva. Se introduce un ciclo administrativo independiente de la producción y se separa el nombre de registro de la propuesta de nombre físico. Las filas de scope anteriores retienen identidad y la vista scope_history incorpora procedencia y fecha de las altas posteriores. La tabla scope_additions da identidad a los reintentos de altas manuales. La vista de trabajo usa el resumen de cada encargo y renderiza páginas de 24. [Reglas de filtrado y validación](poc-0.3.3.md).

## Esquema 6 y cierre

job_cycles determina la revisión vigente por el mayor ID del encargo dentro del cliente. El INSERT de una revisión restablece producción y aplica la prioridad del elemento de scope cuando se especifica. close_rule almacena el requisito administrativo por encargo. El cierre se deriva con la producción y las entregas del ciclo; no tiene columna persistida. La migración no aplica retroactivamente la reactivación ni reasigna entregas sin revisión. La ruta alternativa de una revisión puede vincularse una vez desde el selector nativo, con los mismos controles de directorio que el alta. [Decisiones y aceptación](poc-0.3.4.md).

## Esquema 7 y análisis de almacenamiento

La tabla storage_paths identifica una ruta relativa dentro de un cliente. Conserva la medición, la comprobación más reciente y la protección persistente del recurso. El campo retired_at admite una futura retirada documentada. Ningún comando de esta versión lo establece. Las relaciones con encargos y revisiones se consultan en las tablas originales, incluidos los encargos archivados. inventory.rs reúne esas relaciones y coordina el trabajo en segundo plano. storage_scan.rs recorre metadatos con handles de lectura. inventory_eligibility.rs calcula la candidatura a partir de la medición y el ciclo vigente. La simulación de React suma únicamente las hojas seleccionadas. [Reglas, limitaciones y aceptación](poc-0.4.0.md).

## Esquema 8 y revisión supervisada

La transacción del inventario guarda el total por cliente y la huella de cada carpeta analizada para revisión. El total se mide desde la raíz con independencia de las filas de inventario. cleanup.rs vuelve a resolver el cliente, la ruta, los vínculos y el ciclo en SQLite. Registra el resultado por carpeta. El prototipo del adaptador Shell se compila solo con las pruebas. [Seguridad, procedimiento y límites](poc-0.4.1.md).

## Esquema 9 y validación independiente

La migración conserva las filas de `cleanup_history` y distingue las comprobaciones antiguas mediante el detalle escrito por la 0.4.1. Un índice único por cliente, carpeta y solicitud hace idempotentes los reintentos de una misma acción. El ejecutable de validación crea una base con el mismo esquema en un laboratorio temporal exclusivo. Persiste el intento antes de llamar al Shell y confirma su resultado en una transacción por elemento. Una interrupción conserva la incertidumbre y nunca programa un nuevo traslado. [Proceso y límites](poc-0.4.2.md).

## Encargos y referencias históricas en el esquema 10

Un encargo puede tener una referencia saliente al trabajo que lo originó. Las claves compuestas de `job_relations` exigen el mismo cliente en ambos extremos. La desigualdad estricta entre el ID de origen y el nuevo ID excluye ciclos y autorreferencias. El alta del encargo, su relación y su pertenencia al scope se confirman juntas antes de preparar la carpeta. Los tokens identifican reintentos en scopes nuevos, adiciones y registros independientes.

Un ajuste comprueba el cierre vigente del origen en Rust bajo la misma transacción de escritura. Una referencia «Basado en» también admite producción abierta. Cada nueva ruta se asigna mediante el mecanismo de colisiones del laboratorio. Las rutas históricas de revisiones reservan el nombre incluso cuando falta la carpeta.

Los ciclos de revisión anteriores conservan sus identificadores y sus entregas. El evaluador de almacenamiento cuenta las asociaciones físicas del original y sus revisiones. Las referencias entre encargos sirven para navegar. La ficha y Archivos consultan la misma evaluación de Rust basada en la última medición y el estado administrativo actual.

## Limpieza asistida del laboratorio 0.4.6

La ventana independiente tiene su propia lista de comandos, una base SQLite temporal y una única muestra ficticia elegible. Rust revalida la muestra y solicita al Explorador que la muestre seleccionada. La intervención sobre la carpeta queda a cargo de la persona. El historial registra asistencia y observaciones del origen. La consulta de sesiones anteriores es de solo lectura. Las bases de cliente utilizan el esquema 10. [Protocolo](poc-0.4.6-c.md) · [Límites de la versión](poc-0.4.6.md).

## Limpieza 1.0 del MVP

La ficha del encargo y Archivos del cliente comparten el diálogo de revisión. En una revisión individual o en el paso actual de una secuencia, **Abrir carpeta para revisar** solicita a Explorer que abra el directorio del candidato. Cada apertura se solicita por separado. Rust coteja los identificadores, el ciclo y el análisis con SQLite y vuelve a comprobar la elegibilidad, la ubicación y la evidencia local de esa carpeta. La apertura sirve para consultar los materiales. Cualquier retirada queda a cargo de la persona en Windows.

**Comprobar disponibilidad local** consulta la misma carpeta y muestra si está disponible, ausente, modificada o en estado desconocido. Si la evidencia difiere o la lectura queda incompleta, la observación invalida la selección y conserva la última medición. **Analizar carpetas** renueva explícitamente el inventario y el total del cliente. Una ausencia solo describe la ruta observada. El destino y el espacio físico liberado quedan sin confirmar. SQLite v12 conserva la ruta histórica, el estado administrativo y los documentos del encargo.

### Validación manual en CW-Laboratorio

1. En una sesión de prueba con clientes y materiales ficticios, prepara dos carpetas elegibles con nombres similares. Analiza el cliente.
2. Desde **Ficha del encargo → Archivos → Revisar archivos → Revisar carpeta**, abre una de ellas y confirma en Explorer que se abrió la ruta de ese encargo. Vuelve y comprueba que figura como disponible.
3. Repite desde **Archivos → Limpiar archivos → Revisar carpeta**. Prueba también una secuencia y comprueba que pausar, omitir y continuar solo cambian el recorrido.
4. En una validación física autorizada, aparta manualmente la candidata ficticia y pulsa **Comprobar disponibilidad local** en la revisión que dejaste abierta. Comprueba la ausencia y la invalidación de la selección. Consulta la ficha, el historial y el enlace de entrega. Si Windows propone una eliminación permanente, cancela.

### Limpieza 2.0

La investigación de selección nativa acreditó la resolución exacta de un elemento por el Shell y la identidad de la raíz y los objetos en una sesión de laboratorio. Los handles protegieron los objetos existentes frente a las aperturas probadas para escritura o renombrado. Otro hilo pudo crear nuevas entradas en el árbol fijado antes de entregar la selección. Se conservan el informe y la regresión de esa prueba. [Viabilidad de la selección individual](poc-0.5-g3-c.md)

G3-B2/B3 conserva el diario simulado con persistencia durable y reconciliación tras interrupciones. Si se retoma la asistencia nativa, una futura migración deberá distinguir sus registros de los simulados. El reciclaje directo, las operaciones múltiples, los permisos específicos y la restauración acreditable quedan como líneas de investigación. [Diario de asistencia](poc-0.5-g3-b2-b3.md)

## SQLite v13 y limpieza manual

En el código del Hito B, `cleanup_authorizations` registra la autorización específica por cliente, carpeta, encargo, ciclo y entrega verificada. El evaluador solo admite la autorización para cambios locales acreditados con huella de contenido e identidad. El backend coteja de nuevo la evidencia al confirmar y al preparar la apertura de limpieza. Una observación incompatible invalida la autorización y los cambios de ciclo o verificación impiden reutilizarla.

`manual_cleanups` registra la confirmación del usuario y la ausencia bajo una raíz válida. Conserva el evento histórico al detectar que la carpeta reapareció. La vista `storage_availability` deriva el estado físico y permite proyectarlo junto al estado administrativo. El historial de revisión registra ambas decisiones. La métrica de espacio físicamente liberado sigue sin medición.

Desde C.2.2, la preparación comprueba únicamente la carpeta que el usuario solicita abrir. La lectura de evidencia ocurre fuera de una transacción de escritura. Al confirmar una autorización o solicitar la apertura, Rust coteja el contexto de SQLite dentro de una transacción breve y conserva los handles de la ruta. Explorer recibe la ruta ya validada en esa solicitud. Si la carpeta sigue presente al finalizar, se comprueba su contenido para detectar modificaciones desde el análisis. Si está ausente, la comprobación de ruta y la confirmación posterior solo consultan el directorio y sus ancestros. [Mediciones y límites de C.2.2](hito-c-2-2-limpieza.md)

La activación migra una copia validada del SQLite v12 del mismo perfil a `workspace-v13.sqlite3` y conserva el origen. La sección de Limpieza 1.0 anterior describe el MVP publicado. [Migración, límites y pruebas del Hito B](hito-b-limpieza.md) · [Instalación y recuperación](instalacion.md#sqlite-v13-en-el-código-del-hito-b)

## Progreso y consistencia del inventario

El análisis devuelve una instantánea confirmada y comunica el avance por un canal Tauri asociado a cliente y operación. Durante la medición de carpetas cuenta unidades del conjunto descubierto. Las demás etapas son indeterminadas. Rust mantiene una sola ejecución de inventario por proceso y arbitra las mutaciones relevantes por cliente. La escritura y la proyección de resultados se completan en una transacción con un último punto de cancelación antes de confirmar. [Hito C.2](hito-c-2.md)

## Evolución post-MVP

El perfil `org.creativeworkspace.update-acceptance` habilita el plugin oficial exclusivamente con la característica Cargo `update-acceptance`. La confianza se configura al compilar. Rust conserva el paquete firmado, coordina las operaciones incompatibles y valida una instantánea coherente antes de autorizar NSIS. La comprobación ocurre por solicitud en Configuración. [Arquitectura y validación de D.3](hito-d-3-integracion-actualizador.md)

El [backlog activo](backlog.md) reúne las incidencias de campo y los requisitos transversales de notificaciones. El [diagnóstico del Hito A](hito-a-diagnostico.md) identifica las piezas que intervienen en la evolución de Limpieza 1.0.

El inventario distingue los nombres administrativos nuevos de las entradas existentes observadas bajo directorios fijados por handle. Si la medición de raíz fue parcial, antes de generar SHA-256 comprueba por metadatos si el candidato también lo es. Una medición completa que necesita evidencia mantiene las dos lecturas independientes. Los contadores de actividad corresponden a la unidad actual y la muestra de omisiones relativa al cliente vive en la sesión. La inicialización reutiliza los clientes que leyó al validar la base para preparar el laboratorio. [Decisiones de C.2.1](hito-c-2-1-rendimiento.md)

## Recuperación del actualizador en D.4

El ensayo usa copias con identificador independiente, WebView2 propio y subdirectorio administrativo Operativo. La migración sigue el flujo existente de v12 a v13. El perfil de D.3 mantiene sus ubicaciones.

Si existe un comprobante de traspaso, el perfil de actualización comprueba versión esperada, ejecutable, directorio e inscripción NSIS por usuario antes de comparar SQLite y consumirlo. El registro permite detectar un reemplazo parcial. La firma del paquete se valida por separado antes de ejecutar NSIS. Un fallo conserva el comprobante y bloquea la activación. La reparación requiere reinstalar la versión esperada y recuperar la disponibilidad del respaldo correspondiente. [Procedimiento y límites](hito-d-4-validacion-actualizaciones.md#recuperación)

# C.2.1 · Rendimiento, inicialización y omisiones del inventario

14 de diciembre de 2026. Desarrollo sobre SQLite v13 y versión comercial 0.5.0.

## Evidencia de campo y diagnóstico

El propietario observó 29,4 GiB, 368 archivos en la medición del encargo, ocho elementos omitidos y «Nombre de entrada no admitido». A las 15:52:50 terminó con limitaciones, disponibilidad parcial y candidato bloqueado. La duración estimada fue de 10–13 minutos. Durante los primeros seis minutos el indicador permaneció en 0 de 6 carpetas y la navegación seguía disponible. La referencia del MVP (13–15 GB en unos 30 segundos) corresponde a otra carga y configuración. Se desconoce el nombre de las ocho entradas y la distribución del tiempo en esa ejecución.

La raíz, la jornada y cada carpeta tienen observaciones independientes que pueden recorrer los mismos descendientes. La raíz calcula el total lógico por metadatos. Los tamaños por carpeta tampoco requieren leer contenido. Para una carpeta reclamada con producción finalizada, política de revisión y verificación, la evidencia anterior sí leía cada archivo local admitido y calculaba SHA-256, incluso si otro elemento volvía inútil la evidencia. Si la primera pasada era completa, se repetía el hash para detectar cambios. Si era parcial, se descartaba todo el trabajo criptográfico. Este recorrido de almacenamiento era idéntico en v0.5.0 y antes de C.2.1. En la muestra sintética domina el coste de evidencia en debug. La prueba de campo carecía de telemetría de bytes leídos y perfil de compilación confirmado.

La reserva del análisis actualiza un mutex breve y conserva una señal atómica de cancelación. El trabajador nativo recorre archivos fuera de la transacción de escritura. El alcance de esa transacción comprende persistencia, evaluación y confirmación. La conexión configura una espera SQLite de hasta cinco segundos por contención. La reproducción sintética completó las etapas. El conteo anterior de carpetas solo cambiaba cuando acababa una carpeta entera.

## Cambios y garantías

- El contenido se sigue leyendo dos veces para obtener evidencia favorable. Si la raíz detectó omisiones, cada candidato recibe antes una comprobación local por metadatos. Cuando esta ya es parcial se abandona la generación de evidencia para ese candidato. Una incidencia ajena permite todavía medir independientemente una carpeta completa. Una raíz con descubrimiento fallido impide producir evidencia favorable. Se evita la precomprobación adicional cuando la raíz estaba completa. Los resultados de metadatos jamás sustituyen al digest.
- El perfil de desarrollo optimiza solo la dependencia SHA-256 del inventario. Se reutiliza la identidad del directorio dentro de su handle y se evitan asignaciones repetidas al comprobar nombres de proveedores. Se conservan los recorridos independientes de raíz y carpetas, sus controles de estabilidad, la revalidación de operaciones de limpieza y la separación por cliente.
- La barra muestra la unidad actual y, como máximo cuatro veces por segundo dentro de una unidad, archivos examinados, bytes lógicos y bytes realmente leídos para evidencia. Las primeras dos cifras representan la unidad y evitan sumar sus sucesivas pasadas. La tercera incluye cada lectura de contenido. Las etapas y los límites de carpeta conservan sus eventos propios. Se mantiene el indicador de actividad, incluso con cero carpetas terminadas.
- Cancelar cambia el estado visual inmediatamente. Rust consulta la señal durante descubrimiento, entradas, lecturas de 64 KiB, agregación de hashes, evaluación por fila y escrituras. El último control precede al commit. Un resultado confirmado prevalece si la solicitud llega tarde. Un acceso al sistema operativo, la ordenación en memoria, una sentencia SQLite y el commit en curso pueden tardar hasta regresar. Las mediciones de cancelación registran el retorno nativo y excluyen la latencia del IPC.
- Inicialización. El HTML presenta la identidad White & Gold antes de React. El componente de arranque sigue informando de la preparación y gestiona recuperación y errores. La base activa conserva la validación de versión, integridad, claves foráneas, relaciones y tablas. El laboratorio reutiliza los clientes obtenidos en la validación para decidir si prepara la carpeta de demostración. El espacio operativo espera el resultado de inicialización y la lectura de clientes. El primer cliente carga encargos, scopes y relaciones en paralelo desde SQLite. El recorrido de inventario, SHA-256 y el catálogo de sincronización se solicitan bajo demanda. En una primera alta se prepara y activa una base nueva. Convertir una base previa requiere instantánea verificada, migración y activación sin reemplazarla. Estos pasos tienen un coste distinto del arranque ordinario.

## CW-010 · Compatibilidad y advertencias

El mensaje lo emitía `storage_scan::visit` si `file_name().to_str()` fallaba o si `fsops::component` rechazaba el nombre. Solo se conservaban el contador y el primer motivo. La política administrativa rechaza la virgulilla y los espacios exteriores. Crear un nombre de encargo impone además 72 unidades UTF-16. El recorrido anterior aplicaba el filtro de componentes (255 unidades), nunca el máximo administrativo de 72. Una ruta larga por sí sola no activa aquel mensaje.

El recorrido valida componentes enumerados bajo directorios fijados. Admite espacios iniciales e interiores, tildes, caracteres Unicode representables, nombres largos y archivos ordinarios con atributos oculto y temporal. Conserva la exclusión de dispositivos DOS, sintaxis de ruta o flujos alternos, componentes ambiguos, puntos o espacios ASCII finales y nombres que excedan 255 unidades UTF-16. La representación textual exige UTF-16 válido. El recorrido impone un máximo de 64 niveles bajo la unidad examinada y el resolvedor por handle usa un búfer de 32 768 unidades. No se introdujo un corte de ruta total a 260 caracteres. La prueba crea físicamente una ruta superior a 260 y verifica sus bytes y huella. Una segunda muestra de 65 niveles reveló un desbordamiento de pila en el recorrido recursivo de debug. El búfer de lectura de 64 KiB se reserva ahora una sola vez en el heap para las dos pasadas de evidencia. La medición por metadatos prescinde de él. La compatibilidad extrema sigue dependiendo del volumen, las API y el entorno de Windows.

Los puntos de reanálisis, marcadores de sincronización, ubicaciones registradas como sincronizadas, atributos remotos y enlaces físicos múltiples mantienen sus bloqueos. La observación de nombres externos no otorga permisos para crear, abrir, trasladar o limpiar por una ruta suministrada desde React.

En Archivos → Inventario, «Análisis con limitaciones» permite desplegar hasta 16 ejemplos únicos de la última ejecución confirmada del cliente, con ruta relativa y motivo. El total de omisiones por medición puede superar la muestra. Un directorio que no se puede enumerar identifica el directorio conocido. Un conflicto de apertura incluye el diagnóstico del sistema. Una ubicación especial sigue excluida. La muestra permanece en memoria durante la sesión y el diagnóstico agregado sigue en SQLite al reiniciar. Una cancelación conserva la instantánea anterior.

## Mediciones controladas

Tres repeticiones por condición en Windows, sobre TempDir. Muestra de 101 archivos y 16 879 616 bytes (uno de 16 MiB y cien de 1 KiB en dos niveles). Para la variante parcial se añadió un marcador sintético. Cada fila muestra la mediana en milisegundos. Las columnas de evidencia excluyen el tiempo de medir la raíz. El MVP se midió desde un archivo temporal de la etiqueta, con el mismo fixture y sin cambiar de rama. Las repeticiones comparten la caché del sistema. No se extrapolan a un SSD, volumen, antivirus o perfil ajeno.

| Código y perfil Rust | Raíz completa, metadatos | Evidencia completa | Carpeta parcial |
|---|---:|---:|---:|
| v0.5.0 debug | 32 | 717 | 401 |
| C.2 antes, debug | 32 | 718 | 371 |
| C.2.1 debug | 31 | 107 | 15 |
| v0.5.0 release | 24 | 78 | 35 |
| C.2.1 release | 22 | 72 | 10 |

En debug, la evidencia completa mejoró 6,7 veces frente a C.2 y el caso parcial 24,7 veces. La muestra completa mantuvo 33 759 232 bytes leídos para las dos evidencias. La parcial pasó de una lectura del contenido admitido a cero bytes de contenido. El tamaño lógico siguió siendo exacto. En release la diferencia de la carpeta completa fue pequeña y ambas versiones debieron generar SHA-256. La diferencia debug/release del MVP con datos idénticos es medible independientemente de la anécdota de campo.

Un segundo fixture integró SQLite, dos encargos, una jornada y un candidato verificado de 16 MiB. Tres inventarios debug completos tomaron 39,2–41,5 ms. Los intervalos de preparación, raíz, descubrimiento, carpetas, escritura, evaluación y confirmación fueron respectivamente 2,8–3,1 / 2,7–3,4 / 0,34–0,40 / 29,2–30,5 / 1,3–1,6 / 0,77–0,79 / 2,1–2,3 ms. Esta carga contiene solo dos archivos. El número de entradas y las comprobaciones de identidad influyen además del tamaño.

Al cancelar tras el primer bloque de evidencia se leyeron exactamente 65 536 bytes. Desde la señal hasta el retorno nativo se midieron 47–66 µs en debug y 32–43 µs en release (tres repeticiones por perfil). Las pruebas independientes de reversión comprueban el contenido y la fecha de la instantánea anterior.

| Inicialización sintética | Resultado |
|---|---|
| Base nueva y reapertura v13, debug | Antes 36–42 ms y 10,7–11,4 ms. Después 20–22 ms y 4,6–5,9 ms. La carga del host varió, por lo que el ahorro atribuible a retirar una consulta no está aislado |
| Base nueva y reapertura v13, release actual | 12–13 ms y 3,0–3,2 ms |
| Tauri/WebView2 debug, perfil nuevo | Hasta el callback de setup 334–415 ms. Preparar la base 24–48 ms |
| Tauri/WebView2 debug, reapertura del mismo perfil | Hasta setup 377–405 ms. Inicialización de la base 6,1–7,4 ms |
| WebView2 y React compilado, encargo ficticio habilitado | Tres perfiles WebView nuevos con base v13 preparada. Debug 454 / 467 / 1 719 ms; release 360 / 401 / 457 ms. Medición desde la creación del runtime hasta la detección del botón en el DOM |
| Navegación del documento hasta detectar el encargo en WebView2 | Debug 107 / 122 / 1 070 ms; release 95 / 104 / 175 ms |

La prueba de interfaz embebida utilizó la misma compilación de React, ventana oculta e IPC nativo. Los ensayos de setup y reinicio utilizaron una ventana de prueba sin React. No se cronometró el primer píxel, un arranque en frío del sistema operativo, el servidor Vite, una migración de tamaño representativo ni el instalador operativo. La muestra debug incluyó una ejecución lenta. Estos resultados no atribuyen la demora visual del propietario a v13 ni prueban que haya desaparecido.

## Pruebas y alcance de archivos

Pasaron 85 pruebas npm, la compilación de producción y 113 pruebas de la suite ordinaria Rust, con 12 omitidas por defecto. Los benchmarks y el recorrido nativo de WebView2 se ejecutaron por separado. En Edge se aprobaron 34 combinaciones de escenario y viewport con IPC ficticio (general, supervisado, limpieza, toast/copia e inventario). El recorrido de inventario comprobó también el contenido del desplegable de omisiones y los contadores, y se repitió sobre la compilación final. La primera ejecución de Edge dentro del sandbox falló al iniciar la GPU; los recorridos pasaron usando perfiles temporales fuera del sandbox.

- Motor y arranque: `src-tauri/Cargo.toml`, `src-tauri/src/{fsops,storage_scan,inventory,main,upgrade,supervised}.rs`.
- Presentación: `index.html`, `src/{useStorageScan.ts,StorageScanProgress.tsx,Storage.tsx}`.
- Regresiones y cronometraje: `src-tauri/src/{storage_scan,tests_inventory,tests_delivery,tests_distribution}.rs` y `tests/storage-scan.cjs`.
- Continuidad: `AGENTS.md`, `PROJECT_CONTEXT.md`, `docs/backlog.md`, `docs/arquitectura.md`, `docs/hito-c-2.md` y este informe.

Se conservaron los cambios previos de C.1, C.1.1 y C.2, el contenido preexistente de JobRequest, los lockfiles, la versión y el esquema. Se usaron muestras temporales. La intervención quedó local en dev/poc-0.5 sobre ca648894e2ec.

## Repetición por el propietario

1. Abrir el laboratorio mediante `npm.cmd run dev:lab`. Conservar los 29,4 GiB donde están. Registrar perfil de compilación, volumen, cliente, condiciones de caché y hora de inicio. Para comparar versiones usar el mismo perfil, conjunto de archivos y estado de verificación.
2. Desde Archivos ejecutar el análisis. Durante la carpeta grande, anotar unidad, archivos, tamaño lógico y lecturas de evidencia. Alternar entre Archivos y Encargos. Al terminar, anotar tiempo, conteos y estado. Desplegar las omisiones y comparar los motivos con las ocho anteriores.
3. En una ejecución separada, cancelar durante la lectura de contenido. Medir desde el clic hasta el resultado definitivo, comprobar que permanece la observación anterior y reintentar. Toda carpeta parcial debe seguir bloqueada.
4. Para el arranque, medir desde lanzamiento del ejecutable hasta primer contenido y hasta poder abrir el encargo. Registrar por separado el arranque mediante Cargo/Vite, una ejecución del binario de laboratorio ya compilado, perfil nuevo y reapertura del mismo perfil. Repetir al menos tres veces. La creación o migración de la base se mide en su propio grupo.

## Resultado de la repetición del propietario

El análisis de los mismos 29,4 GiB terminó en menos de un minuto frente a la estimación previa de 10–13 minutos. El propietario constató que la barra comunica la actividad, los contadores de archivos y bytes funcionan y la navegación permanece disponible. La pantalla blanca de arranque no volvió a aparecer en esa ejecución. Siguen pendientes el cronometraje de arranque, la cancelación con la muestra de campo y el cotejo del recuento y motivos de omisión.

La autorización, la preparación y la apertura en Explorer presentaron esperas adicionales en una carpeta pesada. El propietario las describió como similares a la duración del nuevo análisis y no cronometró cada etapa. La observación se registró como CW-011. [Diagnóstico, mediciones separadas y cambios de C.2.2](hito-c-2-2-limpieza.md)

## Cierre funcional del Hito C

14 de diciembre de 2026. El propietario acept? funcionalmente CW-008, CW-009 y CW-010. En los mismos 29,4 GiB estim? una mejora desde aproximadamente 10?13 minutos hasta menos de un minuto. La pantalla blanca no reapareci?. El cotejo individual de omisiones, el cronometraje de arranque en campo y la cancelaci?n con esa muestra quedan sin resultado espec?fico registrado.

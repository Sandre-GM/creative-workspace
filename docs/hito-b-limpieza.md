# Hito B · Limpieza local y disponibilidad

14 de diciembre de 2026 · Desarrollo posterior al MVP publicado 0.5.0

El propietario aceptó CW-001 a CW-004 tras completar las pruebas manuales en laboratorio. El flujo mantiene la retirada bajo control del usuario en Windows. [Backlog](backlog.md) · [Contexto del proyecto](../PROJECT_CONTEXT.md)

## Decisiones y comportamiento

| Incidencia | Implementación |
|---|---|
| CW-001 | **Autorizar limpieza** aparece en Archivos y en el diagnóstico de la ficha si el único bloqueo corresponde a cambios locales acreditados. La confirmación explica que los cambios podrían carecer de respaldo. Rust revalida el contexto y la huella antes de escribir. La verificación y la entrega conservan sus registros originales. |
| CW-002 | Después de **Finalizar limpieza**, una ausencia comprobada permite confirmar la retirada o continuar sin confirmarla. Una ausencia histórica comprobada permite **Confirmar limpieza anterior** en un ciclo cerrado que cumple la política administrativa y los bloqueos estructurales. Las carpetas confirmadas se consultan con el filtro **Limpiadas**. |
| CW-003 | La proyección distingue ausencia esperada, ausencia inesperada, accesibilidad y evaluación de limpieza. Las tarjetas y fichas muestran **Archivos locales limpiados**. El historial conserva producción, entregas, revisiones, cierre y conservación. |
| CW-004 | Las vistas de encargos e historial usan la proyección de disponibilidad, y la ficha consulta también la observación de cada carpeta de revisión. Las acciones de apertura se ajustan a la última observación. Al invocar la apertura, Rust autoriza de nuevo la ubicación. Las rutas y enlaces de entrega permanecen consultables. |

La autorización se liga al cliente, carpeta, encargo, ciclo, entrega verificada, fecha de verificación y SHA-256 del inventario. La huella existente incorpora identidad de los directorios y archivos, metadatos de archivos y contenido. Un análisis compatible conserva la autorización. Un cambio de huella o la pérdida de evidencia observada la invalida. La aplicación vuelve a comprobar ciclo, entrega, verificación, política, pertenencia, rutas protegidas, vínculos compartidos y validez de la observación al evaluar y preparar la apertura. Una fecha de modificación desconocida o una huella insuficiente impiden autorizar.

Para acreditar una ausencia, el backend abre y valida la raíz y los ancestros existentes con handles, comprueba sincronización y exige que Windows indique un componente ausente bajo esa raíz. Un error de acceso, una raíz inaccesible y los puntos de reanálisis bloquean la confirmación. Cuando se detecta que reapareció la carpeta, el estado actual vuelve a derivarse de la observación y se conserva el evento de limpieza anterior. La ausencia previa invalida la autorización original. Los bytes previos se muestran como medición lógica histórica, se excluyen de la simulación de candidatos y el espacio físico liberado sigue sin medición.

## Persistencia y recuperación

La migración aditiva crea `cleanup_authorizations`, `manual_cleanups` y la vista `storage_availability`. Las claves foráneas compuestas mantienen cliente, carpeta, encargo y revisión dentro de su contexto. El historial existente recibe un evento por decisión confirmada. Las observaciones de v12 se conservan como llegaron y las ausencias históricas requieren confirmación explícita.

En el primer inicio de una compilación con este código, un predecesor del mismo perfil se copia, se migra en una transacción y se verifica antes de activar `workspace-v13.sqlite3`. El archivo v12 permanece intacto. Si falla la migración, el espacio de trabajo queda sin montar. Para volver a la compilación anterior se usa la base v12 original. Las decisiones registradas después de migrar pertenecen a la copia v13. [Instalación y recuperación](instalacion.md#sqlite-v13-en-el-código-del-hito-b)

## Validación manual en desarrollo

Usa exclusivamente el perfil de laboratorio y materiales ficticios. Cierra instancias previas. Desde el repositorio ejecuta `npm.cmd run dev:lab` y abre un cliente de prueba. Si vas a validar la migración, usa primero una instantánea **ficticia** v12 en el perfil de laboratorio y guarda su huella.

1. Crea dos encargos con archivos ficticios, registra sus entregas, verifícalas, finaliza producción y selecciona **Considerar para limpieza**. Modifica un archivo de uno de los encargos después de verificar y analiza. Comprueba que el encargo intacto es candidato y el modificado requiere autorización.
2. Abre **Autorizar limpieza**, cancela y comprueba que el bloqueo permanece. Confirma, reinicia y vuelve a analizar. Comprueba que sigue siendo candidato con la misma evidencia. Modifica de nuevo los archivos o crea otra revisión y verifica que la autorización queda sin efecto. Comprueba también la protección directa y una dependencia compartida con un encargo pendiente.
3. Desde **Revisar carpeta**, abre el directorio exacto en Explorer y aparta manualmente la carpeta ficticia. Pulsa **Finalizar limpieza** y **Confirmar retirada manual**. Comprueba el filtro **Limpiadas**, la exclusión de candidatos y el tamaño histórico. Verifica que tarjetas, historial y ficha ocultan la apertura local y conservan el enlace registrado.
4. Aparta otra carpeta ficticia fuera de la revisión. Analiza y comprueba que figura como ruta no encontrada. Usa **Confirmar limpieza anterior** y vuelve a comprobar. Restituye físicamente una carpeta ya reconocida y analiza. Comprueba su disponibilidad e historial. Repite la comprobación con la raíz ficticia inaccesible para verificar que el sistema evita confirmar una ausencia.
5. Con la muestra v12, comprueba que el primer inicio muestra los mismos clientes, encargos y entregas. Cierra la aplicación y valida `user_version=13`, `integrity_check=ok` y cero filas de `foreign_key_check` en la copia v13. Coteja la huella v12. Comprueba que las ausencias históricas requieren intervención explícita.

## Cobertura y límites

- `npm.cmd test` pasó 85 pruebas. `npm.cmd run build` compiló correctamente.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` pasó 103 pruebas, con 0 fallos y 9 casos omitidos por la configuración ordinaria. La prueba de symlink temporal pasó al ejecutarla aparte con `--ignored`.
- `node tests/ui-smoke.cjs` y sus recorridos `--cleanup`, `--supervised`, `--job-context` y `--storage-scan` pasaron las 26 configuraciones de ventana en Edge con IPC ficticio. Se usaron perfiles temporales fuera del sandbox después de un fallo de arranque de la GPU dentro del sandbox.

Las regresiones Rust usan TempDir e incluyen reapertura de SQLite, cambios de contenido e identidad, ciclo nuevo, evidencia incompleta, protección, dependencias pendientes, ausencia, raíz inaccesible simulada por retirada del directorio ficticio, junction de prueba, reaparición, conservación del historial y migración desde una base v12. La intervención se limita a desarrollo y laboratorio. La instalación operativa y la versión comercial permanecen en su estado anterior.

## Archivos de implementación

- Migración, arranque y proyección. [v13.sql](../src-tauri/sql/v13.sql) · [upgrade.rs](../src-tauri/src/upgrade.rs) · [main.rs](../src-tauri/src/main.rs) · [store.rs](../src-tauri/src/store.rs)
- Evaluación, revalidación y disponibilidad. [cleanup.rs](../src-tauri/src/cleanup.rs) · [inventory.rs](../src-tauri/src/inventory.rs) · [inventory_eligibility.rs](../src-tauri/src/inventory_eligibility.rs) · [delivery.rs](../src-tauri/src/delivery.rs) · [fsops.rs](../src-tauri/src/fsops.rs) · [workspace_roots.rs](../src-tauri/src/workspace_roots.rs)
- Confirmaciones y proyecciones de interfaz. [CleanupReview.tsx](../src/CleanupReview.tsx) · [Storage.tsx](../src/Storage.tsx) · [JobDetail.tsx](../src/JobDetail.tsx) · [JobState.tsx](../src/JobState.tsx) · [jobContext.ts](../src/jobContext.ts) · [main.tsx](../src/main.tsx)
- Regresiones añadidas o actualizadas. [cleanup.rs](../src-tauri/src/cleanup.rs) · [tests_memberships.rs](../src-tauri/src/tests_memberships.rs) · [cleanup-review.cjs](../tests/cleanup-review.cjs) · [job-context.test.mjs](../tests/job-context.test.mjs)

## Hito B.1

La lista compacta agrupa disponibilidad y conservación en la primera columna. El contenido define la altura natural de cada fila y las demás columnas se centran. Las tarjetas conservan su distribución. La cabecera de la ficha y Archivos comparten la evaluación y el diálogo de autorización. Al confirmar se vuelve a evaluar y la acción desaparece cuando deja de corresponder.

Pasaron 85 pruebas de npm, la compilación de producción y 18 configuraciones de navegador con IPC ficticio. El propietario confirmó la aceptación visual y funcional de B.1. La publicación intermedia consolida A, B y B.1 en desarrollo. El siguiente hito es C. La desconexión real de un volumen queda pendiente para la validación integral del Hito E. La versión comercial sigue siendo 0.5.0. Estado actualizado el 14 de diciembre de 2026.

En C.2.2 la preparación se limita a la carpeta actual y el mismo comando solicita su apertura. Conserva las comprobaciones de elegibilidad, ruta, contenido e identidad descritas en este hito. [Cambios y validación de CW-011](hito-c-2-2-limpieza.md)

# PoC 0.4.3 · Encargos relacionados

## Recorrido de aceptación

1. En un cliente ficticio, registra un trabajo desde el scope de hoy. Cambia la producción varias veces durante las correcciones. Se conserva el mismo ID y la misma carpeta. Registra una entrega, verifícala y finaliza producción.
2. Desde Encargos o desde la vista previa de un scope selecciona **Ajuste de trabajo anterior**. Busca el original cerrado y guarda. Comprueba que el nuevo ID está pendiente y que su ruta empieza por la fecha local de la nueva solicitud. Puedes usar otro scope o dejarlo independiente.
3. Desde **Trabajo relacionado** abre la ficha del original y vuelve al ajuste. Si existe un enlace, **Abrir entrega anterior** utiliza la entrega registrada del origen. La recuperación de materiales es manual. Una entrega nueva pertenece al encargo en cuya ficha se registró.
4. Usa **Basado en trabajo anterior** para tomar un trabajo como referencia durante cualquier etapa. Los dos encargos conservan estados y políticas independientes.
5. En un registro anterior con revisiones, abre **Historial de revisiones** y **Entregas**. Comprueba ID de ciclo, ruta y enlaces. Un encargo independiente muestra Entregas y Archivos.

## Diagnóstico de la diferencia entre filtros

En R3, `selectJobs` filtra la política `review`. En Rust, `claims` registra la carpeta del original y añade una asociación por cada revisión. Una revisión sin carpeta explícita usa la ruta original. El evaluador bloquea una ruta con varios ciclos aunque el ciclo vigente haya sido verificado. Una revisión con carpeta distinta se evalúa según su propia ruta. También pueden intervenir protección, falta de entrega, medición incompleta o cambios posteriores.

La regresión `four_marked_jobs_two_eligible_folders_with_two_historical_cycles` crea cuatro encargos terminados con política de revisión. Dos reutilizan físicamente la carpeta del original para un ciclo histórico, con entrega y verificación vigentes. El resultado es cuatro marcas administrativas, dos carpetas aptas y dos bloqueos por ruta compartida. Se usaron datos ficticios. Para conocer el diagnóstico de un registro concreto, analiza el espacio y abre **ficha del encargo → Archivos → Evaluación de limpieza**. Cada fila muestra el motivo, la disponibilidad y el riesgo observado.

## Migración y recuperación

El esquema 10 añade `job_relations` e `independent_requests`. El arranque reconoce la base v9, toma una instantánea compatible mediante SQLite, comprueba su integridad y migra una copia en una transacción. Valida claves foráneas y recuentos antes de activar `workspace-v10.sqlite3`. Conserva tanto la base de origen como el respaldo. La aplicación continúa usando el mismo laboratorio. La actualización no convierte revisiones ni reorganiza carpetas antiguas.

## Verificación

Se probaron el cambio de estados sin revisiones, las carpetas independientes en fechas diferentes, la consulta del enlace histórico con el ID de su propietario, los reintentos, los límites de cliente, los ciclos inválidos, las rutas reservadas, la evaluación independiente de ambos trabajos y la reapertura tras migrar una base ficticia con dos revisiones y dos entregas. El recorrido de interfaz usa Edge con IPC ficticio. Las pruebas de Rust ejercitan SQLite y directorios temporales reales.

El validador de Papelera conserva el protocolo R3 y opera sobre su propia muestra. La aceptación interactiva, los enlaces nativos y la sustitución concurrente durante la llamada al Shell siguen sujetos al procedimiento de Windows. El traslado de carpetas del espacio de trabajo permanece bloqueado. [Procedimiento del laboratorio](poc-0.4.2-r3.md).

| Comprobación en Windows x64 | Resultado |
| --- | --- |
| Node | 15 pruebas aprobadas |
| Rust y SQLite | 60 pruebas aprobadas en la suite ejecutada con la junction excluida, cuatro entradas ignoradas incluidas dos auxiliares de proceso |
| TypeScript, Vite y Clippy | Correctos, Clippy comprobado con todos los targets y avisos como errores |
| Edge con IPC ficticio | 1366×768 a 100 % y 125 %, 1920×1080 a 100 % y 150 % |
| Junction y symlink de directorio, ejecutados por separado | Fallaron al crear los fixtures. Windows denegó la junction y devolvió el error 1314 para el symlink |
| Shell interactivo y sustitución concurrente durante el reciclaje | Pendientes de aceptación en un laboratorio Windows con las capacidades adecuadas |

## Incidencia conocida

Al navegar repetidamente entre encargos relacionados pueden acumularse los controles de edición. Volver a la lista y abrir la ficha de nuevo restablece su presentación. [Incidencia #1](https://github.com/Sandre-GM/creative-workspace/issues/1) · [Corrección y validación en 0.4.4](poc-0.4.4.md).

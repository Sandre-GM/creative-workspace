# PoC 0.5-G3-B2/B3 · Diario de asistencia

El esquema v12 añade `assistance_attempts` y `assistance_events`. El arranque reconoce la base v11 como origen y activa una base v12 independiente con el procedimiento existente de instantánea verificada. El historial anterior conserva su significado. La asistencia nueva solo tiene un adaptador simulado, accesible desde las pruebas de Rust.

## Autorización y reinicio

Cada confirmación vincula una carpeta, un cliente, un encargo y un ciclo con la observación del inventario. Persiste la raíz y ruta exactas, las identidades de volumen y objeto desde la raíz hasta la hoja, la huella de contenido, una huella del contexto administrativo, los controles locales simulados y la fecha. El intento y su primer evento se confirman juntos. Las comparaciones de solapamiento usan límites de componentes e identidades de ancestros. Las escrituras posteriores añaden eventos fechados.

Un objeto de Windows con nombre identifica al propietario vivo durante la reserva y la solicitud. El sistema libera su handle si el proceso termina. La ejecución propietaria conserva la conexión SQLite entre fases y adquiere una segunda transacción inmediata para reevaluar las condiciones y entregar la selección simulada. Esa entrega es una operación en memoria. El período entre ambas transacciones permite cambios administrativos legítimos y la revalidación los comprueba antes de entregar la selección.

| Punto de interrupción | Consulta tras reiniciar |
|---|---|
| Antes del primer commit | No existe autorización durable. |
| Tras la reserva, antes de solicitar o después de solicitar sin guardar el retorno | Apertura de Explorer no confirmada. El mismo ID permite consultar el intento. |
| Tras guardar el retorno | Se recupera la respuesta del simulador, incluida una negativa. |

Una carpeta presente e íntegra sigue dejando el intento pendiente de resolución explícita. Una ausencia exige reconocer la raíz y el padre originales. Una restauración exige además una ausencia registrada en ese mismo intento y coincidencia posterior de identidad y huella. Las observaciones concluyentes conservan la cadena observada y, cuando existe la hoja, su identidad y huella. Un cierre individual termina la toma de observaciones de ese intento. Su historial sigue disponible. El destino, los bytes físicos liberados y el cierre administrativo no se deducen de una ausencia.

## Repetir la aceptación en CW-Laboratorio

Desde la raíz del repositorio, en Windows 11, ejecutar:

```powershell
cargo test --offline --locked --manifest-path src-tauri/Cargo.toml v12_migration_preserves_v11_documents_and_rejects_partial_ddl
cargo test --offline --locked --manifest-path src-tauri/Cargo.toml inventory::assistance
```

La primera prueba genera una v11 ficticia en un temporal `CW-Laboratorio-*`, con revisiones, entregas verificadas, relaciones, periodos de scope y rutas históricas. Invoca el mismo actualizador que el arranque. Comprueba la integridad SQLite, las claves foráneas, la equivalencia documental, la conservación byte a byte del origen y la reversión ante un fallo de DDL. La segunda usa bases temporales y un modelo de carpetas en memoria. El auxiliar de proceso se ejecuta desde sus pruebas padre. Ambas órdenes funcionan sin iniciar Tauri ni seleccionar una base del perfil habitual.

## Límite para G3-C

La exclusión entre procesos, las transacciones y la persistencia se prueban con Windows y SQLite reales. La selección, la ubicación y los cambios de contenido del nuevo flujo se simulan. G3-C debe validar la identidad de una raíz habitual autorizada, excluir ubicaciones desconocidas o sincronizadas y mantener completamente protegido el árbol durante la entrega. En CW-Laboratorio se deberá ensayar el cambio concurrente de un descendiente y el rechazo de árboles que no puedan fijarse por completo. Después corresponderá integrar la confirmación individual desde ficha y Archivos, incluida la instrucción de cancelar ante una propuesta de eliminación permanente.

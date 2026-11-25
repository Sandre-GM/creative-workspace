# Trabajo en Creative Workspace

## Flujo de colaboración

- Parte de la etiqueta `v0.2.0` para reproducir la entrega. Desarrolla la PoC 0.3 sobre `dev/poc-0.3` y conserva los commits anteriores.
- Revisa `git status` y `git diff --cached` antes de confirmar. Usa únicamente datos ficticios en ejemplos y pruebas. Comprueba especialmente los enlaces, adjuntos, archivos nuevos y lockfiles; los patrones de exclusión solo cubren nombres conocidos.
- Incluye en la descripción de cada cambio las pruebas ejecutadas, el efecto en bases previas y cualquier validación pendiente de Windows. La instalación reproducible está en [docs/instalacion.md](docs/instalacion.md).

La PoC 0.3 se desarrolla para Windows 11. Antes de tocar rutas, lee docs/arquitectura.md y ejecuta los casos de docs/validacion-windows.md.

- React presenta datos y llama a comandos por ID. Rust valida las entradas y decide las rutas. Los comandos nuevos no deben aceptar rutas absolutas suministradas por la interfaz.
- Conserva SQLite como fuente administrativa. Confirma el registro antes de crear directorios. Usa la misma identidad al reintentar y preserva los errores recuperables.
- Usa exclusivamente el laboratorio de la aplicación o TempDir para las pruebas. No añadas capacidades genéricas de shell, filesystem, borrado o movimiento.
- Evita seguir puntos de reanálisis durante cualquier operación. Una comprobación textual de prefijo por sí sola es insuficiente.
- Ejecuta npm test, npm run build y cargo test con el manifiesto de src-tauri. Documenta qué verificaciones quedaron sin ejecutar.
- Para cambios incompatibles con la base, incorpora una migración transaccional y prueba una base de la versión anterior. Para cambios de seguridad añade una regresión en Rust.
- Mantén fuera de Git las bases, las carpetas de trabajo, los adjuntos y los datos personales. No publiques ni configures un remoto sin autorización explícita del destino.

- Usa claves compuestas por cliente en las relaciones scope/encargo. Separa la identidad del encargo, el nombre editable en el scope y el nombre físico asignado.
- Los cambios a la vista previa del analizador deben conservar el texto original y exigir confirmación explícita del encargo de destino para revisiones.
- Prueba migraciones con una base ficticia anterior y ensaya colisiones contra una carpeta ocupada con un archivo testigo. Conserva ambos lockfiles.

## Entregas y recuperación

- Conserva las entregas como altas independientes. Asocia cada registro con cliente, encargo y revisión mediante claves compuestas. La verificación es una confirmación manual única con fecha propia.
- Mantén separadas las decisiones de finalización y conservación. Una política administrativa no autoriza cambios en los archivos.
- Abre enlaces únicamente desde una entrega registrada del cliente y encargo activos. Valida HTTPS al registrar y al abrir. Los fixtures usan dominios reservados y datos ficticios.
- Para recuperar una revisión, abre únicamente directorios existentes y validados bajo la raíz del cliente. Conserva los vínculos históricos incluso si el volumen o directorio no está accesible.
- Prueba la actualización desde una copia 0.2 en un temporal. Conserva intacta la base de origen y activa la nueva solo tras validar integridad y relaciones. Mantén pendiente la prueba de junctions para la fase de limpieza.

## Arranque y estados desde 0.3.2

Monta el espacio de trabajo solo después de confirmar la inicialización y leer los clientes. Para migrar, usa una instantánea verificada y activa el destino sin reemplazar bases existentes. Las conexiones operativas deben fallar si desaparece la base activa. Conserva las marcas históricas incluso cuando se resuelva una decisión contradictoria. En lista y ficha usa la misma proyección de encargos de SQLite. Tras cambiar la interfaz ejecuta también `node tests/ui-smoke.cjs` después de compilar.

## Organización desde 0.3.3

Conserva folder_title como nombre físico previsto y folder como asignación histórica. Las operaciones administrativas solo escriben SQLite. Comprueba las relaciones dentro de la transacción de retirada. Conserva posiciones, título, texto original y fecha de los elementos de scope. Usa scope_history para leer tanto vínculos históricos como incorporaciones posteriores. Los filtros se ejercitan con varios cientos de encargos ficticios.

## Ciclo de trabajo desde 0.3.4

Toda alta de revisión pasa por el disparador de SQLite que reactiva la producción dentro de la misma transacción. Calcula la entrega con el ID de la revisión vigente (NULL para el original). Mantén separados el acceso al último enlace histórico, la verificación y la conservación. Conserva los vínculos al mover a papelera. Al cambiar el flujo ejecuta las regresiones del esquema v5 y el recorrido compilado desde Scopes, incluido el retorno del foco.

## Inventario desde 0.4.0

Mantén el análisis limitado a las carpetas ficticias del laboratorio. Usa identificadores para los comandos de apertura y protección. Guarda las mediciones por cliente y ruta en una transacción al terminar el recorrido. Una cancelación conserva la instantánea previa. Prueba cualquier cambio al evaluador con una fecha que mezcle varios ciclos y con un archivo compartido entre carpetas. Las pruebas de entradas especiales usan recursos sintéticos. Documenta por separado los casos que dependan de permisos de Windows.

## PoC 0.4.1

Trabaja en dev/poc-0.4. El total lógico procede del recorrido de la raíz y la evidencia SHA-256 pertenece a una observación concreta. Conserva los bloqueos nativos incluso si la interfaz envía IDs manipulados. La prueba de Papelera crea su propio origen ficticio. Nunca le agregues un argumento de ruta ni la expongas mediante IPC. Antes de habilitar un ejecutor, demuestra el aislamiento del laboratorio, la revalidación durante el traslado y los resultados parciales y de reinicio. Consulta docs/poc-0.4.1.md.

## PoC 0.4.2

El IPC de validación inicia un proceso sin argumentos de datos. El proceso crea su propia muestra y base de datos antes de pedir confirmación. Mantén privada la función que recibe la ruta para el Shell. Cualquier prueba de aceptación debe usar el mismo comprobador, adaptador y verificación de restauración que el ejecutable. Conserva el identificador de la solicitud de comprobación durante reintentos. El silencio del Shell, la ausencia de una ruta y un intento pendiente nunca constituyen evidencia de traslado. [Protocolo de validación](docs/poc-0.4.2.md).

Para modificar el validador ejecuta la prueba diferencial de renombrado con y sin archivo hijo abierto. Verifica el SHA-256 tras resolver los elementos Shell, la identidad del testigo y la evidencia posterior incluso si el Shell devuelve un HRESULT de fallo. [Diagnóstico R2](docs/poc-0.4.2-r2.md).

En R3 exige evidencia física independiente del HRESULT. Conserva los eventos originales y prueba la persistencia en un segundo proceso. [Validación de la Papelera](docs/poc-0.4.2-r3.md).

## Encargos relacionados desde 0.4.3

Para nuevos flujos de captura usa trabajos independientes. Las correcciones durante la producción permanecen en el encargo abierto. Los insertos históricos en revisiones conservan su semántica anterior. Mantén las referencias al origen dentro de la transacción de alta y limitadas al mismo cliente. El inventario solo debe considerar dependencias físicas. Al cambiar las relaciones ejecuta la regresión de cuatro encargos marcados, las migraciones v9 y el recorrido compilado de navegación al origen. [Informe de la versión](docs/poc-0.4.3.md).

## Seguridad del laboratorio 0.4.5

Mantén el único origen físico ligado a la sesión generada por Rust. Comprueba las identidades, la copia recuperable, el testigo y el historial al reabrir. Conserva la distinción entre capacidades bloqueadas, pruebas simuladas y resultados nativos. Ejecuta también el recorrido de interfaz con `node tests/ui-smoke.cjs --supervised`. [Protocolo y límites](docs/poc-0.4.5.md).

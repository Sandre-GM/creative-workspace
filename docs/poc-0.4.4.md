# Creative Workspace · PoC 0.4.4

## Incidencia #1

La prueba de navegación ejecutó el frontend compilado de 0.4.3 con tres encargos ficticios. En la primera transición de C a B encontró dos nodos `.recordAdmin` en el DOM. El fallo apareció con los cuatro tamaños y escalas probados. [Incidencia #1 en GitHub](https://github.com/Sandre-GM/creative-workspace/issues/1).

La vista mantenía el mismo contenedor al cambiar de encargo. Dos componentes hermanos, `JobAdmin` y `JobDetail`, usaban el mismo ID como clave. Cuando cambiaba el ID, React reconciliaba una lista de hermanos con claves duplicadas. En el recorrido observado se insertaba el nuevo bloque administrativo y quedaba el anterior. Volver a la lista desmontaba el contenedor completo y retiraba las copias acumuladas.

La 0.4.4 identifica el contenedor completo de la ficha por ID. Al cambiar de encargo se desmonta la ficha anterior con sus controles y sus formularios. El ID activo se deriva del último elemento del historial de navegación. Las transiciones se aplican sobre el historial vigente y el foco pasa al título de la ficha o regresa al elemento de origen cuando se vuelve a la lista.

La primera corrección permitió avanzar hasta reproducir una carrera adicional. Una consulta a la lista tomada antes de editar B llegaba después de guardarlo y volvía a mostrar su prioridad antigua. Ahora solo se aplica la respuesta más reciente de la lista del cliente. Las lecturas de la ficha se invalidan al salir y sus respuestas se aplican únicamente a la visita y la solicitud vigentes.

## Verificación

| Prueba | Resultado |
| --- | --- |
| Node | 15 pruebas aprobadas en la versión de partida y en 0.4.4. |
| TypeScript y Vite | Compilación correcta. |
| Interfaz compilada en Chromium con IPC ficticio | El recorrido general pasó en cuatro resoluciones y escalas. La regresión de la incidencia pasó en las mismas cuatro configuraciones. Cada ejecución hizo diez recorridos C → B → A → B → C y comprobó los bloques, prioridades, estados, entregas, respuestas tardías y acciones por ID. |
| Rust y SQLite real sobre un directorio temporal | 61 pruebas aprobadas. La regresión compara filas y valores de clientes, encargos, scopes, relaciones, revisiones, entregas y verificaciones. Editar, archivar y restaurar B afecta solo a B. También comprueba su carpeta testigo y la identificación del enlace histórico. |
| Clippy | Todos los targets con avisos tratados como errores. |
| Tauri para Windows x64 | Ejecutable de producción compilado para `x86_64-pc-windows-msvc`. |
| Junction y symlink | Se intentaron individualmente. Windows denegó la creación del fixture de junction y devolvió 1314 para el symlink. |

El ensayo de interfaz utiliza un adaptador IPC ficticio. Las aperturas se verifican por cantidad de llamadas y por ID. La prueba de Rust usa las operaciones reales de lectura, edición, archivado y restauración con SQLite y carpetas temporales. La comprobación automática de carpeta ya guardaba `availability` y `checked_at` en 0.4.3. La comparación de registros excluye esos dos campos de observación y comprueba los demás valores.

La aceptación con la ventana Tauri y la apertura real en Explorador o navegador quedan pendientes. El reciclaje de laboratorio conserva el protocolo R3 y requiere su propia validación interactiva. El esquema sigue en la versión 10 y los filtros y protecciones de almacenamiento conservan su implementación.

## Validación manual en Windows 11

1. Cierra la 0.4.3, extrae el ZIP y abre **bin/CreativeWorkspace.exe**. Comprueba que el pie de la aplicación indique **PoC 0.4.4**.
2. En un espacio ficticio, prepara un original **A**, un ajuste **B** vinculado a A y un derivado **C** basado en B. Finaliza y verifica A para que esté disponible como origen de B. Asigna prioridades distintas para reconocer las fichas. Si ya tienes una cadena ficticia, úsala.
3. Abre A desde **Todos** y comprueba que tiene un bloque administrativo. Vuelve a la lista, abre C y repite diez veces **C → B → A → B → C** usando **Trabajo relacionado** y **Volver a la ficha anterior**.
4. En cada paso comprueba que el nombre, ID, prioridad y vigencia coinciden. Debe haber un solo botón **Editar** y un solo menú **Más acciones** en cada ficha vigente. Haz varias transiciones sin esperar a que terminen las comprobaciones de carpeta.
5. En B, cambia la prioridad, archiva y restaura. Confirma que A y C conservan sus datos. Abre la carpeta de B y, si registraste una entrega ficticia en A, usa **Abrir entrega anterior** desde B. Comprueba que la acción solo se abre una vez.
6. Vuelve a la lista y abre C otra vez. La aceptación manual queda registrada cuando la navegación repetida y las acciones anteriores funcionan en la aplicación de escritorio.

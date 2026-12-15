# Backlog de la primera prueba de campo

Mauricio y dos evaluadores externos completaron la recopilación durante el uso real del MVP 0.5.0. **El propietario aceptó CW-001 a CW-006 y los ajustes visuales de C.1.1 en laboratorio. Confirmó la mejora de rendimiento y visibilidad del análisis en C.2.1. CW-011 espera aceptación de campo. CW-007 sigue pendiente de implementación.** La próxima versión queda por determinar. [Contexto vigente](../PROJECT_CONTEXT.md) · [Diagnóstico técnico](hito-a-diagnostico.md) · [Hito C.1](hito-c-1.md) · [Hito C.2](hito-c-2.md)

## Incidencias

### CW-001 · P0 · Autorización manual de limpieza

Las modificaciones locales posteriores o simultáneas a la verificación bloquean encargos cerrados tras reutilizar, mover o modificar materiales. Reanalizar confirma el cambio y mantiene el bloqueo. Conservar la detección y permitir una autorización informada y específica que resuelva exclusivamente ese motivo. Preservar la fecha y evidencia originales de verificación y todos los demás bloqueos. Evaluar la invalidación ante nuevos cambios relevantes. La retirada sigue siendo manual en Windows.

### CW-002 · P1 · Reconocimiento de carpetas limpiadas

Las carpetas retiradas siguen apareciendo como candidatas bloqueadas. Distinguir la limpieza confirmada, la ausencia inesperada y las restricciones efectivas. Excluir las carpetas limpiadas de candidatos bloqueados y de bytes potencialmente liberables. Una ruta ausente requiere evidencia adicional para reconocer una limpieza.

### CW-003 · P1 · Estados y advertencias de almacenamiento

Los encargos limpiados muestran advertencias de ruta ausente e indicaciones de futura limpieza. Representar explícitamente la ausencia esperada y mantener independientes producción, entrega y cierre.

### CW-004 · P1 · Acciones según disponibilidad local

Algunas acciones de apertura permanecen visibles con la carpeta ausente y fallan al usarse. Ajustar tarjetas, listas compactas y fichas según disponibilidad. Preservar las rutas históricas y los enlaces de entrega registrados.

### CW-005 · P2 · Copiar ruta de carpeta

Aceptada en C.1, incluida la escritura en el portapapeles real de WebView2 en laboratorio.

Ofrecer una acción iconográfica accesible en tarjetas, listas compactas y detalles para copiar la ruta absoluta de una carpeta existente. Confirmar la copia con un toast.

### CW-006 · P2 · Notificaciones toast globales

Aceptada en C.1 tras las pruebas del propietario en laboratorio.

Llevar las confirmaciones cotidianas a una zona fija inferior derecha, independiente del desplazamiento. Incorporar tiempos según importancia, cierre manual con teclado, colores semánticos White & Gold y deduplicación. Anunciar sin mover el foco. Conservar los errores críticos persistentes y la validación contextual de formularios.

### CW-007 · P2 · Configuración y actualizaciones

Mostrar versión instalada, comprobar actualizaciones y permitir descarga e instalación segura. Investigar distribución privada, autenticación, firma criptográfica, continuidad de SQLite y recuperación tras fallos. Mantener las credenciales privadas de GitHub fuera de la aplicación.

### CW-008 · P1 · Progreso y control del análisis

El botón deshabilitado y los mensajes actuales ofrecen visibilidad limitada. Añadir barra dorada en la parte superior del área de trabajo, etapas explícitas, progreso medido cuando se conozca el total e indeterminado durante las demás fases. Mantener cancelación accesible, evaluar bloqueo selectivo de operaciones incompatibles, conservar la última instantánea válida ante cancelación o fallo y avisar al finalizar con un toast. Los porcentajes deben derivarse de trabajo medido.

C.2.1 aborda CW-008.1 (coste de la evidencia), CW-008.2 (actividad dentro de la carpeta) y CW-008.3 (cancelación). Sobre la muestra de 29,4 GiB el propietario confirmó menos de un minuto de análisis, barra operativa, archivos y bytes visibles y navegación disponible. Queda pendiente confirmar la cancelación cooperativa en WebView2 con la muestra de campo.

### CW-009 · Arranque e inicialización

Incidencia de la prueba de campo ampliada. Se reutiliza una lectura administrativa y se presenta la identidad de la aplicación desde el HTML inicial. En la nueva ejecución del propietario no reapareció la pantalla blanca. Queda pendiente el cronometraje de arranque visible del laboratorio según el protocolo de C.2.1.

### CW-010 · P1 · Diagnóstico de omisiones y rutas preexistentes

El inventario admite nombres externos legítimos, distingue los bloqueos de seguridad y muestra una muestra acotada de omisiones. Ya se repitió el análisis de 29,4 GiB. El cotejo en campo del recuento y los motivos de las ocho omisiones iniciales queda sin registro. [Informe de C.2.1](hito-c-2-1-rendimiento.md)

### CW-011 · Rendimiento del flujo de limpieza

El propietario observó esperas prolongadas al autorizar, preparar y abrir una carpeta pesada. C.2.2 conserva la revalidación de contenido e identidad al autorizar y al preparar la carpeta actual. La misma solicitud de preparación abre Explorer sin releer los archivos. La lectura queda fuera de la transacción de escritura y permite cancelación cooperativa. Validación técnica completada sobre muestras sintéticas. El propietario acept? el progreso y la retroalimentaci?n de limpieza en laboratorio y confirm? satisfactoriamente la retirada manual. El tiempo de cada etapa en campo queda sin registro. [Informe de C.2.2](hito-c-2-2-limpieza.md)

## Roadmap

| Hito | Objetivo | Alcance |
|---|---|---|
| A | Continuidad documental y diagnóstico técnico | Completado y aceptado |
| B | Corrección del núcleo de limpieza | Completado. CW-001 a CW-004 resueltas y aceptadas |
| B.1 | Ajustes de interfaz previos a la publicación | Completado y aceptado |
| C | Productividad y experiencia de usuario | Completado y aceptado en laboratorio |
| D | Configuración y actualizaciones | CW-007 |
| E | Validación integral y publicación | Regresión, recuperación y distribución. Pendientes la desconexión real de un volumen y una actualización NSIS interrumpida |

Actualizado el 14 de diciembre de 2026. La publicación intermedia en desarrollo consolida A, B y B.1 con SQLite v13. La versión comercial permanece en 0.5.0.

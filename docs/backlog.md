# Backlog de la primera prueba de campo

Mauricio y dos evaluadores externos completaron la recopilación durante el uso real del MVP 0.5.0. **El propietario aceptó CW-001 a CW-006 y CW-008 a CW-011 funcionalmente en el laboratorio. El propietario aceptó visualmente D.2 y D.2.1. D.3 aprobado técnicamente. D.4 verificó migración y recuperación en perfiles aislados. CW-007 sigue pendiente de aceptación definitiva.** Las comprobaciones de campo pendientes se indican en cada incidencia. [Contexto vigente](../PROJECT_CONTEXT.md) · [Diagnóstico técnico](hito-a-diagnostico.md) · [Hito C.1](hito-c-1.md) · [Hito C.2](hito-c-2.md) · [Hito D.1](hito-d-1-actualizaciones.md) · [Hito D.2](hito-d-2-configuracion.md)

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

Configuración global ofrece la búsqueda, descarga, verificación y preparación de NSIS en el perfil de aceptación. D.3 verificó la actualización real entre versiones ficticias mediante HTTPS y una instantánea de SQLite. El servicio sigue inactivo en los perfiles ordinarios. D.4 comprobó una interrupción real y la reparación por reinstalación. Quedan pendientes la aceptación del propietario y la distribución mediante GitHub Releases público, supeditada a su autorización y al cierre de los hallazgos de privacidad y redistribución. [Diseño D.1](hito-d-1-actualizaciones.md) · [Evidencia D.3](hito-d-3-integracion-actualizador.md)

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
| D.1 | Preparación para código abierto y diseño del actualizador | Completado. Revisión de privacidad acotada y diseño documentado. Pendientes las decisiones de publicación y la revisión de adjuntos |
| D.2 | Configuración global y prototipo aislado | Pantalla aceptada visualmente por el propietario. Verificados navegación, manifiesto, descarga y firma de una muestra NSIS |
| D.2.1 | Controles inferiores de la barra lateral | Nuevo espacio y Configuración comparten ancho y altura, con icono y texto centrados |
| D.3 | Integración aislada y protección de datos | Validada una actualización NSIS real entre versiones ficticias con HTTPS, respaldo y reapertura verificada. Aprobado técnicamente. [Evidencia](hito-d-3-integracion-actualizador.md) |
| D.4 | Preparación de distribución | Aprobado técnicamente. Transición manual y recuperación probadas con NSIS y WebView2. Ensayo local del manifiesto. [Resultados D.4](hito-d-4-validacion-actualizaciones.md) |
| E.1 | Preparación para apertura pública | Revisión documental entregada. Pendientes decisiones del propietario sobre privacidad, adjuntos, icono, licencias y administración. [Decisiones E.1](hito-e-1-preparacion-publica.md) |
| E.1.2 | Identidad comercial y visual | Aceptación visual definitiva de Mauricio. [Evidencia y decisiones](hito-e-1-2-identidad-visual.md) |
| E.2 | Candidato privado | Mauricio aceptó la migración real desde 0.5.0 en su cuenta de pruebas. [Informe](hito-e-2-candidato-0.6.0.md) |
| E.3 | Firma y distribución | Preparados el canal estable, la firma local y las correcciones de textos e icono del escritorio. Quedan las protecciones de GitHub y la validación de la distribución real. [Informe](hito-e-3-firma-distribucion.md) |
| E.3.1 | Consolidación privada | Clave pública de producción incorporada a 0.6.0. Consolidación de D y E publicada en `dev/poc-0.5`. [Validación](hito-e-3-firma-distribucion.md#consolidación-e31) |
| E.4.1 | Privacidad, procedencia y licencias | Cuatro huellas históricas verificadas. Los tres textos superaron la revisión. El NSIS histórico contiene rutas personales. La eventual distribución del binario histórico necesita resolver privacidad y acceso a fuentes MPL. [Informe](hito-e-4-1-revision-distribucion.md) |
| E.4.2 | Distribución privada | Historial aceptado, fuentes MPL históricas identificadas y aviso SmartScreen incorporado. Consolidación en main y preparación de la firma local. [Procedimiento](hito-e-4-2-distribucion-definitiva.md) |

El [paquete de main](hito-e-4-2-distribucion-definitiva.md#resultado-del-paquete-estable) está preparado sin firma. Las pruebas automáticas pasaron. Quedan la firma en PowerShell 7, el ensayo del binario exacto y la entrega de avisos y condiciones a destinatarios externos.

E.4.2.1 retira el EXE de v0.5.0 y sustituye el perfil estable offline por WebView2 existente. [Validación](hito-e-4-2-1-webview2.md)

Actualizado el 28 de diciembre de 2026. 0.5.0 sigue siendo la publicación privada disponible. Candidato 0.6.0 aceptado con SQLite v13. CW-007 espera validación desde el canal oficial. E.4.3 espera firma personal y validación en Windows. La apertura requiere resolver las condiciones de WebView2 y comprobar las protecciones de GitHub al cambiar la visibilidad.

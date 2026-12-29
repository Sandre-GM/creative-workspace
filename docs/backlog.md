# Backlog de la primera prueba de campo

**CW-001 a CW-011 quedan cerradas funcionalmente en E.5.** Mauricio aceptó la consulta del canal público desde CW-Laboratorio. El ensayo de instalación de una versión posterior se incorpora a la aceptación de la próxima actualización. CW-012 queda abierta. Las incidencias debajo conservan su contexto histórico. [Contexto vigente](../PROJECT_CONTEXT.md) · [Cierre E.5](hito-e-5-cierre.md)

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

Mauricio aceptó la consulta real del canal estable público desde CW-Laboratorio. Configuración mostró «La versión instalada está al día». D.3 y D.4 acreditan instalación y recuperación en perfiles aislados de ensayo. La próxima actualización debe probar con una versión pública posterior la descarga, la firma, el respaldo, la instalación y la reapertura. [Cierre E.5](hito-e-5-cierre.md)

### CW-008 · P1 · Progreso y control del análisis

El botón deshabilitado y los mensajes actuales ofrecen visibilidad limitada. Añadir barra dorada en la parte superior del área de trabajo, etapas explícitas, progreso medido cuando se conozca el total e indeterminado durante las demás fases. Mantener cancelación accesible, evaluar bloqueo selectivo de operaciones incompatibles, conservar la última instantánea válida ante cancelación o fallo y avisar al finalizar con un toast. Los porcentajes deben derivarse de trabajo medido.

C.2.1 aborda CW-008.1 (coste de la evidencia), CW-008.2 (actividad dentro de la carpeta) y CW-008.3 (cancelación). Sobre la muestra de 29,4 GiB el propietario confirmó menos de un minuto de análisis, barra operativa, archivos y bytes visibles y navegación disponible. Queda pendiente confirmar la cancelación cooperativa en WebView2 con la muestra de campo.

### CW-009 · Arranque e inicialización

Incidencia de la prueba de campo ampliada. Se reutiliza una lectura administrativa y se presenta la identidad de la aplicación desde el HTML inicial. En la nueva ejecución del propietario no reapareció la pantalla blanca. Queda pendiente el cronometraje de arranque visible del laboratorio según el protocolo de C.2.1.

### CW-010 · P1 · Diagnóstico de omisiones y rutas preexistentes

El inventario admite nombres externos legítimos, distingue los bloqueos de seguridad y muestra una muestra acotada de omisiones. Ya se repitió el análisis de 29,4 GiB. El cotejo en campo del recuento y los motivos de las ocho omisiones iniciales queda sin registro. [Informe de C.2.1](hito-c-2-1-rendimiento.md)

### CW-011 · Rendimiento del flujo de limpieza

El propietario observó esperas prolongadas al autorizar, preparar y abrir una carpeta pesada. C.2.2 conserva la revalidación de contenido e identidad al autorizar y al preparar la carpeta actual. La misma solicitud de preparación abre Explorer sin releer los archivos. La lectura queda fuera de la transacción de escritura y permite cancelación cooperativa. Validación técnica completada sobre muestras sintéticas. El propietario acept? el progreso y la retroalimentaci?n de limpieza en laboratorio y confirm? satisfactoriamente la retirada manual. El tiempo de cada etapa en campo queda sin registro. [Informe de C.2.2](hito-c-2-2-limpieza.md)

### CW-012 · Compatibilidad segura con rutas de Windows

Investigar raíces operativas con alias DOS 8.3 y componentes que contienen una virgulilla literal. Reproducir ambos casos por separado en NTFS con fixtures y comprobar que cada grafía admitida identifica el mismo objeto. Conservar las comprobaciones por handle, los bloqueos de puntos de reanálisis y la detección de sustituciones o rutas ambiguas. Evaluar también nombres largos y rutas históricas ya guardadas. Pendiente de diseño. [Diagnóstico E.4.3.2](hito-e-4-3-2-diagnostico-actions.md)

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

E.4.3 verifica el paquete firmado y registra la aceptación de CW-Laboratorio. El borrador espera las comprobaciones de GitHub y del historial. [Verificación previa](hito-e-4-3-publicacion-estable.md)

E.4.2.1 retira el EXE de v0.5.0 y sustituye el perfil estable offline por WebView2 existente. [Validación](hito-e-4-2-1-webview2.md)

Actualizado el 29 de diciembre de 2026. Effic Work 0.6.0 es la versión estable pública con SQLite v13 y WebView2 Evergreen del equipo. La distribución histórica v0.5.0 conserva sus documentos.


**E.4.3.1.** GitHub confirmó permisos de lectura y aprobación automática de PR desactivada. Se verificaron los cinco adjuntos del borrador y la etiqueta v0.6.0 apunta al SHA aprobado. Tras la apertura, comprobar reglas de main y el entorno firma-estable, y ejecutar el workflow antes de publicar. [Informe](hito-e-4-3-publicacion-estable.md#cierre-administrativo-e431)

**E.4.3.2.** Repositorio público. Se reprodujeron los 34 fallos de Actions con un alias temporal 8.3. La suite local pasó con rutas largas. Pendiente confirmar TMP y TEMP en CI y validar el SHA original antes de publicar. [Diagnóstico](hito-e-4-3-2-diagnostico-actions.md)

**E.4.3.3.** GitHub confirmó el alias 8.3 en TMP y TEMP. Con un temporal largo validado, pasaron 91 pruebas npm y 116 Rust, con 13 ignoradas preexistentes. Compilación estable sin firma satisfactoria sobre el SHA aprobado. El borrador sigue sin publicar. Compatibilidad de rutas en CW-012. [Validación](hito-e-4-3-3-validacion-ci.md)

**E.5.** Publicación e integridad verificadas. Se incorpora el temporal largo de CI al workflow estable para el próximo ciclo. [Informe final](hito-e-5-cierre.md)

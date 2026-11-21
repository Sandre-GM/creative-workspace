# Creative Workspace 0.3.4 · Flujo de producción

## Puesta en marcha

Cierra la 0.3.3. Extrae el ZIP y abre `bin/CreativeWorkspace.exe` en Windows x64 con WebView2. Selecciona **Continuar con mis espacios**. El directorio `codigo` contiene la fuente, los lockfiles, las pruebas y la documentación para repetir la compilación.

## Diagnóstico y cambios

En 0.3.3 se calculaba la entrega con la última fecha de todo el encargo. Una revisión generada por scope podía dejar intacto «Finalizado». Además, registrar desde Encargos omitía el scope, y el retiro de registros con vínculos se rechazaba. La versión 0.3.4 calcula la entrega por revisión, reactiva la producción dentro de la operación de alta y cambia únicamente el ciclo administrativo al archivar o enviar a papelera.

| Situación de un encargo vigente | Vista |
| --- | --- |
| Producción en curso, con o sin entregas anteriores | Por atender |
| Finalizado con entrega requerida todavía pendiente | Por atender |
| Finalizado con verificaciones requeridas pendientes del ciclo actual | Por atender |
| Finalizado con todos los requisitos elegidos cumplidos | Cerrados |
| Nueva revisión registrada en ficha o scope | Por atender, producción Pendiente |
| Archivo o papelera | Vista administrativa correspondiente y Todos |

En Entregas se configura el criterio por encargo. El predeterminado exige finalizar producción, registrar una entrega y verificar todas las entregas del ciclo vigente. Las otras opciones permiten finalizar con entrega registrada o al terminar producción. Ninguna modalidad exige URL externa. La elegibilidad para limpieza y el estado de archivos se mantienen independientes.

## Modelo y compatibilidad

- El esquema 6 añade el criterio de cierre, índices por ciclo, una vista de lectura y un disparador de alta de revisión. El cierre se calcula. El ciclo original corresponde a las entregas sin revisión vinculada. La revisión vigente es la última registrada según el ID dentro del encargo.
- El disparador inicia toda revisión nueva en Pendiente y copia la prioridad del scope cuando existe. El texto, fecha y relación se guardan con la revisión y el scope. La migración conserva los estados de producción previos. Si una entrega antigua quedó vinculada al original, permanece allí. El sistema no deduce asociaciones por fecha.
- La base v5 queda conservada. Se crea un respaldo consistente y se valida la copia v6 antes de su activación. Se mantienen el historial de entregas y verificaciones, los enlaces, identificadores y rutas. Un encargo que antes parecía cerrado por una entrega de otro ciclo puede aparecer en Por atender después de migrar.
- Una revisión utiliza la carpeta original si está disponible. Desde Revisiones se puede vincular una carpeta existente dentro de la raíz del cliente cuando la revisión aún no tiene ruta propia. El vínculo anterior de un encargo o revisión queda protegido. Los enlaces históricos siguen en Entregas.

## Uso diario

1. Abre el cliente. Registra un scope con instrucciones completas, o registra un encargo desde Encargos. El selector propone el único scope de hoy según el calendario local. Con varios, requiere elección. Puedes cambiar a independiente, seleccionar otro scope o crear uno explícitamente.
2. Para ajustar un trabajo anterior, clasifica el elemento como Revisión, busca el encargo y confirma instrucciones y prioridad. También puedes incorporarlo a un scope histórico. El alta reabre el trabajo y reutiliza su carpeta siempre que esté disponible.
3. Pulsa el título en una tarjeta, fila o scope para abrir su ficha. Cambia producción en el encabezado. Entregas propone la revisión vigente y permite elegir una anterior. La ficha distingue la entrega del ciclo de la entrega histórica.
4. Usa **Editar** para los campos administrativos y **Más acciones** para archivar o enviar a papelera. La papelera pide confirmación y ofrece deshacer. Archivados y Papelera permiten restaurar desde la lista. Estas acciones conservan archivos y relaciones.
5. **Volver** conserva la vista de procedencia, filtros, página y presentación. Se priorizó el retorno al título de origen sobre un acceso adicional «Mostrar en Encargos» que pudiera cambiar los filtros.

## Pruebas y límites

Resultado de la ejecución en Windows x64: 15 pruebas Node, 30 Rust, una prueba Win32 de conservación de bytes y cuatro configuraciones de Edge aprobadas. Pasaron TypeScript, Vite, Clippy con advertencias como errores y Tauri release. El auxiliar de reinicio Rust se invoca desde su prueba principal.

Se probaron 600 encargos ficticios en los filtros, criterios de cierre, sugerencias de scope con cero, una y varias coincidencias locales, reactivación por scope, prioridad, entregas históricas y entrega directa sin URL. Se migró una base ficticia v5 con revisión, scope y una entrega verificada. Se comprobó el origen byte por byte, la restauración desde papelera y la lectura posterior al cierre de la conexión. La suite heredada incluye reinicio en dos procesos, vínculos cruzados, aislamiento y operaciones sobre carpetas temporales.

El recorrido automatizado en Edge usa el frontend compilado con IPC simulado. Comprueba títulos interactivos, regreso a la segunda página compacta, conservación del foco al volver a un scope, actualización de producción, entrega y verificación, confirmación y cancelación de papelera, deshacer y restauración desde Archivados. Las cuatro configuraciones corresponden a 1366 × 768 al 100 % y 125 %, y 1920 × 1080 al 100 % y 150 %. Los servicios Rust usan SQLite y directorios temporales reales. La prueba de junctions sigue reservada para el módulo de limpieza.

## Aceptación manual pendiente y siguiente iteración

Con un cliente ficticio en WebView2 de Windows 11:

1. Selecciona un scope cuando haya dos del mismo día. Guarda un encargo, ciérralo y reábrelo. Comprueba el scope elegido.
2. Desde otro scope registra un ajuste de un trabajo finalizado y verificado. Espera Pendiente, entrega vigente sin registrar y acceso al enlace anterior. Abre el enlace y la carpeta desde Windows.
3. Abre la ficha por teclado, cambia producción, registra y verifica la entrega vigente. Revisa que la política elegida determine el cierre. Prueba una entrega directa sin URL.
4. Prueba el selector de carpetas con una revisión ficticia que requiera recuperación. Comprueba que no se crea otra carpeta ni se pierde la ruta original.
5. Envía el registro relacionado a papelera, deshazlo y comprueba los mismos scopes, revisiones, entregas y archivos. Repite restaurándolo después de reiniciar.

Para la siguiente iteración se recomienda medir el recorrido de un scope diario completo con datos ficticios representativos y validar con usuarios si conviene ofrecer valores de cierre predeterminados por cliente. No se implementa limpieza física.

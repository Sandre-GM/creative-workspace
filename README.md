# Creative Workspace · PoC 0.4.4

Aplicación local para Windows x64. Cada cliente tiene su espacio, scopes, encargos, revisiones, entregas y decisiones de conservación. La etiqueta estable publicada es `v0.2.0`. El desarrollo de esta versión corresponde a `dev/poc-0.4`. Licencia [MIT](LICENSE).

**Validador R3.** [Guía de restauración, evidencia de integridad y pruebas de seguridad](docs/poc-0.4.2-r3.md).

## Laboratorio de almacenamiento 0.4.5

Extrae el paquete y abre **Validar-Seguridad-Almacenamiento.cmd**. Primero obtendrás un informe de las capacidades de Windows. El mismo lanzador permite abrir la interfaz aislada y comprobar el envío de una única muestra, su restauración y el historial. Usa tu cuenta habitual. [Guía y resultados de la PoC 0.4.5](docs/poc-0.4.5.md).

## Primer inicio de 0.4.5

Cierra la versión anterior, extrae el ZIP y abre `bin/CreativeWorkspace.exe`. Requiere Windows x64 y WebView2. [Instalación desde el código](docs/instalacion.md).

Selecciona **Continuar con mis espacios** para importar los registros anteriores detectados automáticamente. En un equipo nuevo aparece **Empezar**. **Elegir un respaldo anterior** sirve para recuperar voluntariamente una copia de Creative Workspace. Si aparece un error, cierra cualquier otra instancia que esté usando los datos y pulsa **Reintentar**.

La aplicación conserva la base anterior y crea un respaldo consistente `respaldo-*.sqlite3` antes de migrar una copia. La base activa de esta versión es `workspace-v10.sqlite3` en el directorio local de `org.creativeworkspace.poc`. El respaldo cubre registros administrativos. Los materiales permanecen en sus carpetas. Las versiones anteriores y la nueva dejan de compartir cambios después de la migración.

## Estado de la entrega

La 0.4.4 estabiliza la navegación entre encargos relacionados. Si ya usas 0.4.3, abre la nueva versión después de cerrar la anterior. Ambas utilizan el esquema 10. [Informe y validación manual de 0.4.4](docs/poc-0.4.4.md).

Crea trabajos independientes desde Encargos o Scopes. **Ajuste de trabajo anterior** requiere un original cerrado. **Basado en trabajo anterior** admite un original en curso. Ambos reciben un ID, una carpeta de la fecha actual y sus propias entregas. Puedes abrir la ficha y el enlace del original desde **Trabajo relacionado**. [Informe y pruebas de 0.4.3](docs/poc-0.4.3.md).

En Archivos, **Comprobar selección** muestra el resultado por carpeta y conserva abierto el diálogo. **Validar Papelera con una muestra ficticia** abre un laboratorio independiente con su propia base, un encargo de prueba y un testigo. El traslado de encargos del espacio de trabajo continúa deshabilitado. El ZIP incluye un acceso directo al mismo ensayo. [Procedimiento para Windows 11, diagnóstico y pruebas](docs/poc-0.4.2.md).

## Archivos y almacenamiento

**Marcados para revisar limpieza** filtra por política administrativa. **Carpetas aptas para limpieza** filtra por la evaluación técnica. Consulta el motivo por ruta en la pestaña **Archivos** de un encargo marcado.

Entra en un cliente, abre **Archivos** y pulsa **Analizar carpetas**. Despliega una fila para ver la ruta, su última medición, los encargos y las revisiones que la usan. **Proteger carpeta y descendientes** guarda la decisión en SQLite. **Incluir en simulación** muestra cuánto suman las carpetas elegidas. El espacio físicamente liberado figura como **Sin medición**. Los bytes enviados confirmados tienen un contador histórico propio. Cada carpeta de encargo se evalúa por separado dentro de su fecha.

Si falta una carpeta, la fila conserva la ruta y la medición anterior. El título del encargo abre su historial. **Abrir entrega histórica** abre el enlace registrado para recuperar manualmente los materiales. [Condiciones de elegibilidad y pruebas de la 0.4.0](docs/poc-0.4.0.md).

## Organización de encargos

**Por atender** y **Cerrados** se calculan para el ciclo vigente. Durante las correcciones cambia la producción del mismo encargo. Al cerrar se aplica su criterio registrado, que por defecto exige finalizar, entregar y verificar. Los registros con revisiones anteriores conservan su ciclo vigente. Todos los medios admiten entrega sin URL.

El título abre la ficha desde tarjetas, lista y scopes. En el encabezado puedes cambiar producción. **Editar** modifica los datos administrativos. **Más acciones** permite archivar o mover a papelera con confirmación. Ambas vistas tienen restauración y conservan las relaciones.

Al registrar un encargo, el selector de scope propone el único scope de hoy. Con varios, elige explícitamente. También puedes registrar el trabajo independientemente o crear un scope con instrucciones originales. [Informe de 0.3.4 y aceptación](docs/poc-0.3.4.md).

Desde **Scopes históricos**, despliega un scope y pulsa **Añadir encargo** para crear un trabajo o vincular uno existente. La fecha de incorporación queda junto al elemento y el texto original se conserva. [Informe, pruebas y aceptación de 0.3.3](docs/poc-0.3.3.md).

## Entregas y recuperación

1. Desde **Encargos**, busca por nombre, fecha o ID. Selecciona su título.
2. **Trabajo finalizado** describe el encargo. El medio, la fecha y las observaciones describen cada entrega. Puedes asignarla al encargo original o a una revisión concreta. Todos los medios admiten enlace opcional, incluido el trabajo freelance.
3. **Verificar manualmente** permite anotar los materiales comprobados y confirmar su disponibilidad. La aplicación conserva la fecha de esa confirmación. Abrir un enlace o marcar el trabajo como finalizado deja pendiente la comprobación.
4. En **Archivos**, elige **Conservar archivos**, **Proteger permanentemente** o **Revisar para futura limpieza**. Si hay varias marcas históricas, se muestran juntas hasta que decidas. Son decisiones administrativas del encargo y no ejecutan operaciones de disco. La protección es una marca de aplicación, no un cambio en permisos NTFS.
5. Si la copia original es inaccesible, consulta la ruta histórica y las entregas previas. Puedes abrir un enlace registrado con el navegador predeterminado y recuperar los materiales por tu cuenta. Para una solicitud posterior al cierre, selecciona **Ajuste de trabajo anterior**. Puedes consultar las rutas de los ciclos antiguos en **Historial de revisiones**.

## Scopes

1. Selecciona un cliente ficticio y abre **Scopes**. Pega, por ejemplo:

       Prioridad 1: Ilustración de otoño
       P2: Guía editorial

2. Pulsa **Analizar instrucciones**. Corrige títulos y prioridades en la vista previa. Puedes quitar la marca **Crear carpeta** o usar **Añadir elemento manual**. Guardar registra el texto original completo además de los elementos editados.
3. En otro scope escribe «P2: Ajuste de ilustración». Selecciona **Ajuste de trabajo anterior**, busca el encargo cerrado y confirma su identidad. Si solo estás corrigiendo un encargo abierto, usa **Incorporar encargo existente** y cambia su estado desde la ficha.
4. Abre **Scopes históricos** para revisar cada fecha, prioridad y encargo. Un mismo trabajo puede aparecer en varios scopes. Los encargos preexistentes también se pueden vincular.

El analizador toma una línea no vacía como candidato, acepta viñetas, prioridades P1 a P99 y encabezados «Prioridad 2». Las prioridades alta, media y baja equivalen a 1, 2 y 3. Un encabezado de prioridad se hereda en las líneas siguientes hasta el próximo encabezado. Los términos de ajuste o revisión al inicio sugieren una clasificación. Confirma la vista previa, especialmente si el texto copiado contiene encabezados o instrucciones de varias líneas. La prioridad es opcional.

## Carpetas e identidad

Cada alta recibe un ID propio. El primer encargo usa su título como nombre de carpeta cuando está disponible. Ante colisión con una carpeta, un archivo o una ruta ya vinculada, el sistema intenta «Nombre [ID]» y luego un sufijo numerado. Un encargo nuevo nunca adopta una carpeta de encargo preexistente. La fecha MM-DD-AA sí se comparte. Las raíces siguen limitadas a hijos de Laboratorio y exclusivas de un cliente.

Los nombres de encargos admiten Unicode, incluidos acentos, caracteres no latinos y emoji. Una carpeta admite hasta 72 unidades UTF-16 para el título. Se rechazan separadores, caracteres de control, dispositivos DOS, tilde ASCII de alias corto, espacios exteriores y punto final. Las raíces mantienen las reglas ASCII de 0.1. Los elementos administrativos sin carpeta y las descripciones de revisión admiten hasta 240 caracteres.

## Desarrollo reproducible

Instala Node 24.3 o superior, Rust estable MSVC, las herramientas de escritorio de C++ con Windows SDK y WebView2. Desde la raíz:

~~~powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
cargo test --locked --manifest-path src-tauri/Cargo.toml -- --skip junction_is_never_followed
npm.cmd run tauri -- dev
~~~

Compilar el ejecutable con frontend integrado:

~~~powershell
npm.cmd run tauri -- build --no-bundle
~~~

El resultado queda en src-tauri/target/release/creative-workspace.exe. Para generar un instalador NSIS ejecuta npm.cmd run tauri -- build. La entrega incluye el ejecutable de escritorio sin firma. Los lockfiles de npm y Cargo están versionados.

## Pruebas y aceptación

Consulta el [reporte de validación 0.3](docs/validacion-0.3.md), las [decisiones de arquitectura](docs/arquitectura.md) y la [guía para agentes](AGENTS.md). Para la aceptación de funcionalidades heredadas, usa también la [guía Windows de la 0.2](docs/validacion-windows.md).

[Reporte de la PoC 0.3.2](docs/poc-0.3.2.md).

# Effic Work

Effic Work organiza encargos creativos, revisiones, entregas y decisiones de conservación para varios clientes en Windows 11 x64. La aplicación guarda los registros en SQLite local y utiliza las carpetas de trabajo elegidas por cada cliente. Puedes trabajar sin conexión y abrir los enlaces de entrega en el navegador cuando los necesites.

**0.6.0 es un candidato privado aceptado por el propietario.** La distribución oficial espera firma y autorización. Creative Workspace es la identidad técnica del proyecto. Mauricio diseñó la identidad visual. [Candidato y novedades](docs/hito-e-2-candidato-0.6.0.md) · [Firma y distribución](docs/hito-e-3-firma-distribucion.md) · [Licencia MIT](LICENSE) · [Avisos de distribución](docs/avisos-distribucion.md)

## Requisitos de instalación

Windows 11 x64 y Microsoft Edge WebView2 Runtime Evergreen. El instalador estable usa el runtime existente. Si falta, instala Evergreen manualmente desde la [página oficial de Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) y vuelve a ejecutar el instalador de Effic Work.

## Primer inicio

Evalúa 0.6.0 en una VM o cuenta de prueba con datos ficticios. El instalador comparte la identidad de 0.5.0 y actualiza la instalación de la cuenta que lo ejecuta. Comprueba primero su SHA-256. El canal de actualización de producción está inactivo. [Instalación y recuperación](docs/instalacion.md)

El paquete publicado 0.5.0 se instala por usuario e incluye WebView2 Evergreen offline. Su acceso de Inicio se llama **Creative Workspace (MVP)**. Las compilaciones de distribución con la nueva marca muestran **Effic Work**. Pulsa **Empezar** y crea el primer cliente eligiendo una carpeta de trabajo vacía. El historial de las PoC permanece en su ubicación original.

0.5.0 usa SQLite v12. El primer arranque de 0.6.0 migra una copia verificada a `%LOCALAPPDATA%\org.creativeworkspace.app\Operativo\workspace-v13.sqlite3` y conserva la base v12. Cada versión escribe en su propia base. Antes de actualizar, crea una instantánea SQLite coherente siguiendo la guía.

## Estado de la entrega

El instalador está destinado a evaluación privada en una cuenta de prueba. Las capacidades experimentales requieren el ejecutable específico del laboratorio. [Entornos y límites](docs/arquitectura.md).

Crea trabajos independientes desde Encargos o Scopes. **Ajuste de trabajo anterior** requiere un original cerrado. **Basado en trabajo anterior** admite un original en curso. Ambos reciben un ID, una carpeta de la fecha actual y sus propias entregas. Puedes abrir la ficha y el enlace del original desde **Trabajo relacionado**. [Informe y pruebas de 0.4.3](docs/poc-0.4.3.md).

En Limpieza 1.0, **Abrir carpeta para revisar** abre en Explorer la carpeta seleccionada y **Comprobar disponibilidad local** actualiza la observación. Revisa los materiales en Explorer y decide manualmente si corresponde retirarlos. Antes de tomar esa decisión, verifica la entrega y conserva una copia de los archivos que necesites recuperar. [Recorrido de Limpieza 1.0](docs/arquitectura.md#limpieza-10-del-mvp)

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

Cada alta recibe un ID propio. El primer encargo usa su título como nombre de carpeta cuando está disponible. Ante colisión con una carpeta, un archivo o una ruta ya vinculada, el sistema intenta «Nombre [ID]» y luego un sufijo numerado. Un encargo nuevo nunca adopta una carpeta de encargo preexistente. La fecha MM-DD-AA sí se comparte. Cada cliente tiene una raíz exclusiva. En el laboratorio, las raíces son hijos directos de `Laboratorio`.

Los nombres de encargos admiten Unicode, incluidos acentos, caracteres no latinos y emoji. Una carpeta admite hasta 72 unidades UTF-16 para el título. Se rechazan separadores, caracteres de control, dispositivos DOS, tilde ASCII de alias corto, espacios exteriores y punto final. Las raíces mantienen las reglas ASCII de 0.1. Los elementos administrativos sin carpeta y las descripciones de revisión admiten hasta 240 caracteres.

## Desarrollo reproducible

El [contexto vigente del proyecto](PROJECT_CONTEXT.md) resume el estado de desarrollo y enlaza al [backlog de la prueba de campo](docs/backlog.md).

Instala Node 24.3 o superior, Rust estable MSVC, las herramientas de escritorio de C++ con Windows SDK y WebView2. Desde la raíz:

~~~powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm.cmd run tauri -- dev
~~~

Usa `npm.cmd run build:app` para el instalador operativo y `npm.cmd run build:lab` para el ejecutable de laboratorio. La configuración ordinaria de Tauri y Cargo corresponde a desarrollo. Cada modalidad tiene su propio directorio SQLite y WebView2. [Comandos, identificadores y rutas](docs/instalacion.md).

## Pruebas y aceptación

Consulta el [reporte de validación 0.3](docs/validacion-0.3.md), las [decisiones de arquitectura](docs/arquitectura.md) y la [guía para agentes](AGENTS.md). Para la aceptación de funcionalidades heredadas, usa también la [guía Windows de la 0.2](docs/validacion-windows.md).

[Reporte de la PoC 0.3.2](docs/poc-0.3.2.md).

# PoC 0.4.2 · Validación de la Papelera de Windows

**Estado de aceptación: pendiente.** La compilación x64 incluye la prueba interactiva. En el entorno de desarrollo Windows denegó la lectura del catálogo de sincronización antes de llegar a la llamada de reciclaje. La carpeta de prueba y su testigo siguieron en el origen. Para cerrar el hito hace falta un envío real seguido de la restauración comprobada.

## Validación con el ejecutable en Windows 11

1. Extrae el ZIP. En una sesión de escritorio de prueba con disco fijo local y Papelera habilitada, abre **Validar-Papelera.cmd**. También puedes abrir **Archivos → Validar Papelera con una muestra ficticia**. El acceso directo funciona sin instalar Rust, abrir PowerShell ni importar tu base.
2. Acepta crear los materiales de prueba. Cada ejecución genera un directorio temporal exclusivo, una base SQLite independiente, un encargo con entrega verificada, un archivo con contenido identificable y un encargo hermano con un archivo testigo.
3. Si aparece un bloqueo, lee la etapa y el código. El programa muestra la ubicación de **resultado.txt**. Conserva ese archivo. Cuando el informe indica que la comprobación fue bloqueada, la aplicación terminó antes del traslado. Evita cambiar permisos del registro, desactivar la sincronización o elevar la aplicación para obtener un resultado distinto.
4. Si la comprobación pasa, aparece un segundo diálogo con el nombre único, la ruta, el tamaño, la hora del análisis y los estados. **No** cancela el traslado y conserva la muestra. Para el ensayo positivo, pulsa **Sí** después de comprobar esos datos.
5. Windows debe devolver un elemento en la Papelera. El validador exige que el identificador de la carpeta original apunte al directorio de reciclaje del mismo volumen, que los bytes del archivo coincidan allí, que la ruta de origen haya desaparecido y que el testigo conserve su contenido. Un error de comprobación tras llamar al Shell queda como operación parcial o fallida. En ese caso inspecciona la Papelera y el origen antes de repetir el ensayo.
6. En la Papelera abierta por el validador, selecciona únicamente la carpeta con el nombre del diálogo y pulsa **Restaurar**. Vuelve al diálogo y pulsa **Aceptar**. El validador comprueba la identidad y el contenido en el origen, el testigo y el historial administrativo después de reabrir SQLite. El mensaje de aceptación comienza con **Envío y restauración comprobados**. Para comunicar el resultado basta con **resultado.txt**.
7. Para comprobar la UX del espacio de trabajo, analiza un espacio ficticio y selecciona una carpeta candidata. Abre **Revisar selección → Comprobar selección**. El diálogo debe seguir abierto y mostrar un resultado por carpeta. **Cerrar** conserva el resultado. Una nueva revisión cancelada antes de comprobar debe aparecer en el historial como cancelación. El envío de registros del inventario general sigue bloqueado.

## Diagnóstico y alcance

La 0.4.1 trataba un fallo enumerando proveedores como un bloqueo genérico. La 0.4.2 solicita derechos de solo consulta sobre las claves necesarias. Si el registro falla, intenta enumerar todas las raíces registradas mediante el catálogo oficial de proveedores, incluidos los heredados, y resolver todas sus rutas. La consulta de la carpeta usa además un identificador abierto, las comprobaciones de atributos y los marcadores de sincronización. Una respuesta ambigua mantiene el bloqueo. Los errores compartibles identifican la etapa y el código.

Sobre la muestra generada, abrir **UserSyncRoots** devolvió **Win32 5** y el catálogo alternativo de WinRT devolvió **0x80070005**. Esto demuestra una denegación de acceso en la sesión probada. El hecho de que una ruta parezca temporal o local no permite inferir que esté fuera de todos los proveedores.

El comprobador de Rust crea su propia muestra y exige confirmación. La aplicación principal únicamente puede iniciar ese proceso. El traslado usa **ITransferSource::RecycleItem**. No existe alternativa de borrado permanente. Se comprueban el encargo vigente, la evidencia de contenido y el estado de SQLite tras confirmar. Las carpetas padre quedan fijadas por identificadores abiertos. La carpeta de origen permanece fijada durante la resolución del objeto Shell y dispone de un segundo identificador que sobrevive al traslado. El informe distingue envío, restauración y resultado incierto. El espacio físico liberado se indica como **Sin medición**.

El proveedor del Shell necesita poder renombrar el directorio durante la llamada. La defensa frente a sustitución hostil exactamente en ese intervalo sigue pendiente de demostración. El envío de carpetas ordinarias y de lotes permanece deshabilitado. El laboratorio admite un único objeto recién generado por ejecución.

## SQLite e historial

El esquema 9 añade una clave única por cliente, carpeta y acción solicitada. Un reintento de la misma solicitud reutiliza el resultado. La migración sobre una copia clasifica las filas antiguas según el resultado y el detalle de la 0.4.1. Conserva el texto histórico y los vínculos. Los eventos nuevos distinguen simulación, comprobación, cancelación, intento pendiente, envío, fallo y restauración.

El intento queda registrado antes de entrar al Shell. Solo la evidencia positiva permite marcar la carpeta como enviada y actualizar la disponibilidad del encargo en la misma transacción. Ante cierre inesperado, el intento pendiente requiere inspección manual. La ausencia del origen no autoriza completar el diario ni intentar nuevamente el traslado.

## Resultados de pruebas

| Escenario | Resultado |
| --- | --- |
| Node | 15 pruebas aprobadas. |
| Rust | 48 aprobadas en la suite automatizable. La prueba principal de persistencia invoca su auxiliar de reinicio en procesos distintos. |
| Clippy | Todos los objetivos comprobados con advertencias tratadas como errores. |
| TypeScript, Vite y Tauri | Frontend y ejecutable x64 compilados. |
| Edge con IPC ficticio | Cuatro recorridos aprobados a 1366×768 y 1920×1080, con escalas de 100 %, 125 % y 150 %. Incluyen comprobar con el diálogo abierto, cerrar y cancelar. |
| Historial y migración | Reintentos idempotentes, migración v8 sin alterar la fuente, conservación de vínculos y resultado ambiguo o interrumpido tras reabrir SQLite. |
| Política y contenido | Bloqueos para protección, contenedores, revisión vigente, contenido cambiado, sustitución previa con bytes idénticos, archivos abiertos, enlaces duros y operaciones concurrentes. |
| Reparse points | Se verificaron las máscaras de atributos. Las pruebas con una junction y un enlace simbólico reales fallaron al crear los materiales por permisos. Se intentó además crear la junction mediante una API nativa, con error 5. El enlace simbólico devolvió 1314. |
| Reciclaje y restauración | Se ejecutó el ensayo nativo y quedó bloqueado antes del traslado. Pendientes la confirmación visual y la recuperación real en una sesión interactiva. |
| Fallos parciales y cierre inesperado | Se probó la persistencia de un resultado ambiguo y de un intento pendiente. Falta reproducir una interrupción durante una llamada real al Shell y comprobar su reconciliación manual. |

Desde el directorio **codigo** se pueden repetir los ensayos que requieren Windows. El tercero solicita confirmación y restauración solo cuando pasan las comprobaciones de seguridad.

~~~powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml junction_is_never_followed -- --nocapture
cargo test --locked --manifest-path src-tauri/Cargo.toml inventory_skips_directory_symlink -- --ignored --nocapture
cargo test --locked --manifest-path src-tauri/Cargo.toml recycle_generated_fixture_only -- --ignored --nocapture
~~~

**Carpetas reales.** Mantener el envío deshabilitado hasta disponer de evidencia de reciclaje y restauración, pruebas de reparse points y condiciones concurrentes en Windows, y conciliación de resultados interrumpidos. Un ensayo positivo con una muestra establece el comportamiento de ese equipo y volumen.

[Catálogo de raíces de Windows](https://learn.microsoft.com/en-us/uwp/api/windows.storage.provider.storageprovidersyncrootmanager.getcurrentsyncroots) · [Consulta por identificador](https://learn.microsoft.com/en-us/windows/win32/api/cfapi/nf-cfapi-cfgetsyncrootinfobyhandle) · [Reciclaje del Shell](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itransfersource-recycleitem).

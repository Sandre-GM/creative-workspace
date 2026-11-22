# PoC 0.4.1 · Evaluación de limpieza supervisada

## Alcance de la compilación

Usa el ZIP en Windows x64 con WebView2. Cierra la versión anterior, extrae el contenido, abre bin/CreativeWorkspace.exe y elige **Continuar con mis espacios**. La aplicación migra una copia al esquema 8. Conserva la base anterior, el inventario y las relaciones administrativas.

En **Archivos**, pulsa **Analizar carpetas**. El total lógico corresponde al recorrido de la raíz, incluidos archivos sueltos y recursos. Las omisiones y dificultades de acceso se indican junto a las métricas. Puedes buscar y ordenar, expandir las subcarpetas ordinarias, proteger un contenedor y seleccionar encargos para simulación. La protección alcanza a sus descendientes. El total no representa bloques asignados en disco. Windows puede conservar esos bloques mientras los elementos estén en la Papelera.

En **Revisar selección** puedes cancelar, cerrar el diálogo o comprobar las carpetas. La aplicación recarga las reglas administrativas desde SQLite y compara la identidad y el contenido. El historial conserva qué comprobación se bloqueó y por qué. El comando de acceso a la Papelera abre una ubicación fija del Explorador. La recuperación de una entrega externa continúa siendo manual.

## Evidencia y límites

El inventario ordinario lee metadatos. Para encargos finalizados con entrega verificada y política de revisión, el análisis realiza dos recorridos que leen el contenido local ordinario y calculan SHA-256 por archivo. Incluye la ruta, la identidad del volumen y del archivo, la fecha y el tamaño. Ordena las huellas antes de resumir el árbol. Comprueba la ruta normalizada del handle y rechaza entradas especiales, compartidas, inaccesibles o modificadas. Esta evidencia permite comparar el análisis con una comprobación posterior. Las entregas históricas carecen de una huella tomada al verificar manualmente el destino remoto.

Un cambio de selección o la cancelación del diálogo no ejecutan un traslado. El ejecutable distribuido carece de un comando nativo de retirada. La tabla cleanup_history almacena resultados por carpeta. Esta entrega registra bloqueos y conserva retired_at sin rellenarlo. Una cancelación anterior a la comprobación deja el historial intacto. Una comprobación de lote interrumpida conserva las transacciones ya confirmadas.

## Integración nativa de laboratorio

La prueba recycle_generated_fixture_only crea su carpeta sintética y un testigo hermano, sin aceptar una ruta externa. Consulta las raíces de sincronización y valida los ancestros antes de llamar a ITransferSource::RecycleItem con el destino conocido de Papelera. Comprueba el padre del objeto devuelto, la ausencia del origen y los bytes del testigo. El laboratorio de prueba permanece disponible para inspección. El adaptador solo forma parte del binario de pruebas. [Documentación del método de reciclaje](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itransfersource-recycleitem).

## Pruebas

Node pasó 15 pruebas. Rust pasó 41 en la suite disponible, con el auxiliar de reinicio ejecutado desde su prueba principal. Se probaron el total de una raíz con archivo suelto, la alteración de contenido con mismo tamaño y fecha restaurada, el historial tras reabrir SQLite y una migración desde el esquema 7 con protección y tamaño históricos. Las regresiones existentes incluyen trabajo pendiente, revisiones, enlaces duros, bloqueos, colisiones y permisos inciertos. TypeScript, Vite, Clippy y la compilación Tauri x64 completaron sus comprobaciones. Edge recorrió la aplicación compilada con IPC ficticio en cuatro combinaciones de resolución y escala, incluido cancelar el diálogo.

Las tres comprobaciones nativas que requieren permisos específicos se intentaron por separado. Windows denegó crear la junction, denegó crear el enlace simbólico (1314) y denegó consultar las raíces de sincronización antes de llegar al reciclaje. Quedan pendientes el reciclaje efectivo, la evidencia de recuperación en el Explorador, los puntos de montaje, la sustitución concurrente de la ruta y la reconciliación de fallos parciales o de cierres durante un traslado real.

Desde la carpeta codigo del ZIP, en un perfil de prueba de Windows 11, ejecuta:

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml junction_is_never_followed -- --nocapture
cargo test --locked --manifest-path src-tauri/Cargo.toml inventory_skips_directory_symlink -- --ignored --nocapture
cargo test --locked --manifest-path src-tauri/Cargo.toml recycle_generated_fixture_only -- --ignored --nocapture
```

La tercera prueba intenta enviar una sola carpeta generada a la Papelera del perfil de prueba. El resultado satisfactorio debe incluir el elemento en la Papelera y el testigo hermano intacto.

## Condiciones pendientes para habilitar el traslado

El criterio de aceptación de enviar desde la aplicación una carpeta ficticia seleccionada sigue abierto. Antes de conectarlo a la interfaz se debe demostrar que el objeto que el Shell recibe es exactamente el autorizado aun cuando otro proceso cambie la ruta. La elegibilidad administrativa y dos lecturas coincidentes por sí solas no resuelven esa carrera. Hace falta distinguir con evidencia un éxito del Shell de una respuesta ambigua e interrumpida, y reconciliarlo con un diario por elemento. Las pruebas deben incluir un traslado parcial del lote y un cierre entre la respuesta de Windows y la confirmación en SQLite. Para carpetas reales se requiere además verificar límites de proveedor, recuperación efectiva y contar con autorización posterior.

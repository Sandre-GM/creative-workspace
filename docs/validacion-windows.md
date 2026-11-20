# Aceptación de la PoC 0.2 en Windows 11

Usa únicamente el laboratorio ficticio. Cierra 0.1 antes de lanzar 0.2. Para repetir la prueba de actualización puedes conservar una copia de la SQLite ficticia con las aplicaciones cerradas.

| Caso | Acción | Resultado esperado |
| --- | --- | --- |
| Actualización | Abre 0.2 con dos clientes ficticios creados en 0.1 | Mismos clientes y encargos. Una carpeta previamente preparada abre en su ubicación original. |
| Scope híbrido | Pega «P1: Diseño editorial» y «P2: Catálogo», una por línea. Analiza, cambia el segundo título, añade una fila manual sin carpeta y guarda | Se conserva el original sin editar al desplegar el historial. El listado refleja los títulos editados y la fila manual. Solo dos carpetas nuevas. |
| Revisión | En un segundo scope escribe «Ajuste de portada», busca «diseno» y selecciona «Diseño editorial» mediante su ID | La revisión abre la carpeta anterior. El mismo ID aparece en ambos scopes. |
| Revisión ausente | Con la aplicación cerrada, retira manualmente una carpeta de muestra. Guarda una revisión del encargo | Aviso visible, vínculo histórico conservado y carpeta ausente después del guardado. |
| Colisiones | Crea desde Explorer una carpeta «Ilustración» con un archivo ficticio dentro de la fecha de hoy. Da de alta dos «Ilustración» | Tres carpetas diferentes contando la de Explorer, dos IDs distintos y archivo original intacto. |
| Aislamiento | Busca los encargos anteriores desde otro cliente | Solo aparecen trabajos de ese segundo cliente. |
| Fallo parcial | En una raíz ficticia vacía de otro cliente, crea un archivo cuyo nombre sea la fecha de hoy. Guarda un scope con un encargo con carpeta y otro sin ella | Ambos figuran en el historial. El primero permite reintento. Aparta manualmente el archivo ficticio y reintenta. |
| Reinicio y medidas | Cierra ambas ventanas si están abiertas, inicia 0.2, revisa historial, abre y mide una carpeta con contenido ficticio | Persisten original, fecha, prioridad y relaciones. Medir informa archivos, bytes y omisiones. |

Ejecuta npm.cmd test y cargo test --locked --manifest-path src-tauri/Cargo.toml para comprobar también las suites. El caso junction_is_never_followed crea dos directorios temporales ficticios y requiere que Windows permita mklink /J. En el entorno de entrega se denegó ese paso. La prueba sigue fallando explícitamente cuando no puede preparar su muestra.

Para comprobar un instalador, ejecuta npm.cmd run tauri -- build y repite inicio, migración y reinicio con el paquete NSIS en un perfil de prueba. La entrega 0.2 incluye el ejecutable release independiente.

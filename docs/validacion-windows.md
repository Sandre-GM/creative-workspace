# Validación local en Windows 11

Usa un perfil de prueba y únicamente los datos ficticios de esta guía. Trabaja en una unidad local NTFS. Los comandos se ejecutan en la raíz del repositorio.

1. Instala los prerrequisitos del README. Ejecuta npm install, npm test, npm run build y cargo test --manifest-path src-tauri/Cargo.toml. En un entorno con Python, ejecuta también python tests/windows_handles.py. Todas las pruebas Rust deben pasar, incluida la de junctions.
2. Ejecuta npm run tauri -- dev. Crea “Estudio Bruma”, pulsa Seleccionar carpeta y elige “Estudio Demo”. Para el segundo cliente “Taller Lumen”, crea una carpeta vacía “Lumen Demo” dentro del mismo diálogo. Prueba que una raíz ya asignada se rechaza.
3. En Bruma registra “Cartel” y “Portada”. Abre ambos en Explorer. Deben compartir el directorio correspondiente a la fecha local MM-DD-AA. Crea “Cartel” también en Lumen. Las vistas y raíces deben ser independientes.
4. En el Cartel de Bruma crea manualmente un archivo ficticio. Registra “Cartel” otra vez el mismo día. Verifica una sola fila, la misma carpeta y el archivo intacto. Prueba con “../Archivo”, “A:B”, “CON” y un nombre con punto final. Cada entrada debe rechazarse antes de crear una fila.
5. Desde Explorer crea un **archivo** llamado “Bloqueado” dentro de la fecha. Registra un encargo con ese nombre. Debe aparecer una fila con error y el archivo debe conservar sus bytes. Cierra completamente la app. Ábrela de nuevo, comprueba ambos clientes y el error. En el laboratorio retira manualmente ese archivo de prueba y pulsa Reintentar carpeta. Debe actualizarse la misma fila.
6. En la carpeta “Cartel” crea subcarpetas y archivos ficticios. Pulsa Medir tamaño y compara el resultado con Tamaño (bytes lógicos) en Propiedades de Explorer. Con una muestra de varios miles de archivos sigue escribiendo en el campo de encargo o cambia de cliente mientras se mide. La ventana debe responder. El resultado anterior no debe mostrarse en otro cliente.
7. Cierra la app. Retira manualmente una subcarpeta de encargo ficticia. Tras reabrir, verifica que la fila y la fecha continúan. Abrir y medir deben mostrar un error y no recrear la carpeta. Prueba también cancelar el selector y rechazar una carpeta externa creada en TEMP exclusivamente para la prueba.
8. Ejecuta npm run tauri -- build. Instala el paquete NSIS en el perfil de prueba y repite creación, apertura y reinicio en el binario instalado. Registra versión de Windows, WebView2, Rust, Node y resultados. El instalador local se genera sin firma de distribución.

## Alcance de los resultados
Los tests de Node usan SQLite en disco y su propio runtime, no WebView2. El script Python comprueba primitivas Win32 independientemente del binario Rust. La batería Rust usa temporales y ejecuta los módulos de producción. El ciclo de cierre y reapertura de la ventana solo se acredita al completar los pasos interactivos.

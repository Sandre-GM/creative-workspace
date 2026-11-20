# Trabajo en Creative Workspace

La PoC 0.1 se desarrolla para Windows 11. Antes de tocar rutas, lee docs/arquitectura.md y ejecuta los casos de docs/validacion-windows.md.

- React presenta datos y llama a comandos por ID. Rust valida las entradas y decide las rutas. Los comandos nuevos no deben aceptar rutas absolutas suministradas por la interfaz.
- Conserva SQLite como fuente administrativa. Confirma el registro antes de crear directorios. Usa la misma identidad al reintentar y preserva los errores recuperables.
- Usa exclusivamente el laboratorio de la aplicación o TempDir para las pruebas. No añadas capacidades genéricas de shell, filesystem, borrado o movimiento.
- Evita seguir puntos de reanálisis durante cualquier operación. Una comprobación textual de prefijo por sí sola es insuficiente.
- Ejecuta npm test, npm run build y cargo test con el manifiesto de src-tauri. Documenta qué verificaciones quedaron sin ejecutar.
- Para cambios incompatibles con la base, incorpora una migración transaccional y prueba una base de la versión anterior. Para cambios de seguridad añade una regresión en Rust.
- Mantén fuera de Git las bases, las carpetas de trabajo, los adjuntos y los datos personales. No publiques ni configures un remoto sin autorización explícita del destino.

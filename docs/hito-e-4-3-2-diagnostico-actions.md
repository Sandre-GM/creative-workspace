# E.4.3.2 · Diagnóstico del runner Windows

**Clasificación A para la incidencia de CI, con alta confianza y confirmación remota pendiente.** La ruta corta de los temporales basta para reproducir los 34 fallos. El instalador aceptado conserva su validez para este diagnóstico. El repositorio ya es público y Mauricio informa de la configuración de firma-estable. La publicación queda pendiente de una ejecución satisfactoria y de la verificación de las protecciones.

## Evidencia remota

[Run 52440712403](https://github.com/Sandre-GM/creative-workspace/actions/runs/52440712403) · [Job 162222813248](https://github.com/Sandre-GM/creative-workspace/actions/runs/52440712403/job/162222813248). SHA `94ae17c0866ef472bf2553ca44bb9a516fb3a6fb`. Windows Server 2025 Datacenter 10.0.26100, imagen windows-2025-vs2026 20261213.340.1. Cargo terminó con código 101 en las pruebas Rust antes del empaquetado. El log contiene 15 menciones de ubicación física, cuatro de inaccesibilidad en el último análisis, dos de virgulilla y una de ruta de Explorer. Son apariciones de texto y pueden solaparse con aserciones derivadas.

La ruta D:\a\_temp aparece asociada al script de PowerShell y al HOME temporal de checkout. El job no imprimió TEMP, TMP ni std::env::temp_dir(). Se desconoce su valor exacto, el formato físico del volumen temporal y sus ACL. La advertencia sobre Node 20 corresponde a las acciones de GitHub y no explica los fallos Rust.

## Reproducción en Windows 11 Pro 26300

Se reutilizó el ejecutable de pruebas de E.4.2. El diff de src-tauri entre e6f08ff y 94ae17c afecta únicamente a windows/installer.nsi. El código Rust, los fixtures y Cargo.lock coinciden. En un temporal NTFS ordinario se obtuvo un alias real RUNNER~1 mediante GetShortPathNameW. La ruta resuelta, el volumen y el identificador de archivo coincidieron (samefile). El directorio carecía del atributo de reanálisis. Se variaron únicamente las variables de los procesos hijos.

| Ejecución | Aprobadas | Fallidas | Ignoradas |
| --- | ---: | ---: | ---: |
| GitHub | 82 | 34 | 13 |
| Local, TMP y TEMP cortos | 81 | 35 | 13 |
| Local, TMP y TEMP largos | 116 | 0 | 13 |

Los 34 casos de GitHub fallaron en los mismos archivos, líneas y columnas. Al ejecutar solo esos 34, todos fallaron con el alias y todos pasaron con el nombre largo. Las cuatro frecuencias de mensajes también coincidieron en ese subconjunto. La prueba adicional local fue native_location_probe_preserves_fixture_and_logs_denial. Su rama depende de checked_root, que consulta volumen, proveedores y marcadores. GitHub la aprobó y no registró la rama tomada. No se atribuye esa diferencia a un permiso concreto.

Con TMP corto y TEMP largo fallaron dos controles de selección de raíces y medición. Con TMP largo y TEMP corto ambos pasaron. Es la prioridad documentada de [Rust en Windows](https://doc.rust-lang.org/std/env/fn.temp_dir.html). La misma cuenta, carpeta y permisos producen resultados opuestos. Para explicar los 34 fallos no hace falta suponer una diferencia de Windows Server, corrupción de datos, falta de permisos o sustitución de archivos.

## Mecanismo e impacto

- [Selección de raíces](../src-tauri/src/workspace_roots.rs) valida todos los componentes de la ruta operativa mediante [fsops::component](../src-tauri/src/fsops.rs). El alias del antecesor contiene una virgulilla y se rechaza antes de registrar la raíz.
- [confirm_location](../src-tauri/src/storage_scan.rs) obtiene el nombre final del handle con GetFinalPathNameByHandleW. Compara la ruta esperada con el nombre normalizado y exige además la coincidencia canónica. Una grafía corta puede fallar la primera condición aunque la identidad coincida. El cortocircuito puede impedir incluso evaluar la segunda. La identidad por volumen e índice se comprueba por separado.
- [Inventario](../src-tauri/src/inventory.rs) traduce errores en Inaccesible. La [elegibilidad](../src-tauri/src/inventory_eligibility.rs) bloquea la limpieza y produce fallos derivados al esperar evidencia, tamaños o autorizaciones. Las pruebas de Shell también comparan ubicaciones.
- El perfil operativo usa app_local_data_dir y las raíces seleccionadas. Los temporales de las muestras de Papelera pertenecen a pruebas o laboratorio. Un TMP abreviado por sí solo no demuestra un fallo operativo. Sí existe una restricción real si la raíz entregada a la aplicación contiene un alias 8.3 o una virgulilla literal. Se rechaza de forma conservadora. No se observó pérdida de datos ni se ensayó sobre datos reales.

## Propuesta para validar el SHA original

En una ejecución diagnóstica autorizada futura, usar un workflow auxiliar en una rama independiente que verifique y extraiga el SHA fijo en Windows. Registrar las rutas temporales originales y el nombre final de una muestra inocua, su identidad, tipo de volumen y atributos, sin volcar el entorno ni secretos. Antes de Cargo, crear una carpeta exclusiva bajo RUNNER_TEMP con nombre largo normal, verificar sus ancestros, ausencia de puntos de reanálisis y coincidencia con el nombre final. Asignar la ruta DOS larga absoluta a TMP y TEMP solo en el paso de pruebas. Conservar el comando completo `cargo test --locked --manifest-path src-tauri/Cargo.toml` y propagar cualquier fallo. Exigir 116 aprobadas, 0 fallidas y las 13 ignoradas preexistentes. Conservar los registros para comparar con el job original.

Reintentar el mismo job sin cambiar el entorno no garantiza el resultado. El workflow vigente exige main y que inputs.revision coincida con github.sha. El ensayo auxiliar acredita el código de la revisión original. La ejecución estable en main sigue siendo una validación independiente y cualquier ajuste del workflow necesita autorización. Este diagnóstico no cambia la aplicación ni requiere construir o firmar otro candidato. Si persisten fallos con rutas largas verificadas, investigar la resolución por handle, ACL, proveedores y raíces operativas antes de publicar. Una corrección que alterase el binario sí requeriría nueva construcción y firma.

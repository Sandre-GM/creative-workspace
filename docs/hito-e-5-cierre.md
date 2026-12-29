# E.5 · Cierre de Effic Work 0.6.0

Mauricio aceptó el instalador firmado y las pruebas funcionales y visuales. En CW-Laboratorio consultó el canal público y Configuración mostró «La versión instalada está al día». CW-001 a CW-011 quedan cerradas funcionalmente. D.3 y D.4 conservan la evidencia de instalación y recuperación aisladas. La instalación real de una versión estable posterior desde 0.6.0 queda para su propia aceptación.

## Evidencia pública del 29 de diciembre de 2026

- Repositorio público Sandre-GM/creative-workspace. Release estable y latest v0.6.0 publicada a las 15:33 UTC. La etiqueta apunta a `94ae17c0866ef472bf2553ca44bb9a516fb3a6fb`. [Release](https://github.com/Sandre-GM/creative-workspace/releases/tag/v0.6.0)
- latest.json disponible anónimamente por HTTPS y coincidente con el adjunto. Los cinco archivos se descargaron sin autenticación. Se cotejaron las cuatro entradas de SHA256SUMS.txt y los cinco digests publicados. Se verificó la firma Tauri sobre los bytes descargados, el nombre original y la versión con stable.pub. SHA-256 del EXE `a95e9fbb1643aa0bb45dfd6de1db5ee9c30f3774aa895679fb928e088f13e360`. [Manifiesto](https://github.com/Sandre-GM/creative-workspace/releases/latest/download/latest.json)
- El ruleset activo Protect main aplica restricciones de borrado y de actualizaciones que reescriben el historial. El entorno firma-estable tiene una política de despliegue limitada a la rama main. La consulta pública del entorno devolvió la regla de rama, sin una regla de revisores. [Ruleset](https://github.com/Sandre-GM/creative-workspace/rules/30754517) · [Entorno](https://github.com/Sandre-GM/creative-workspace/deployments/firma-estable)

## Infraestructura de próximas versiones

El workflow estable utiliza el mismo método de E.4.3.3 para verificar el temporal mediante el nombre final, la identidad por volumen e índice y los atributos de sus ancestros. TMP y TEMP se asignan solo dentro del paso de pruebas. Se mantienen npm test, cargo test --locked y el token de lectura. El control negativo queda en la rama auxiliar.

En el runner auxiliar de E.4.3.3 pasaron 91 pruebas Node y 116 Rust, con 13 ignoradas preexistentes, y compiló NSIS sin firma. En E.5 se validó localmente el nuevo script, invocándolo como lo hace el workflow desde un temporal con alias 8.3. Pasaron 89 pruebas Node y las 116 Rust del ejecutable de pruebas de código equivalente, con 13 ignoradas preexistentes. Los dos casos Node que generan claves quedaron fuera de esta comprobación local. El workflow conserva esas pruebas. La ejecución integral del workflow actualizado corresponde a la próxima versión. E.5 conserva la etiqueta y los adjuntos de 0.6.0. [Validación remota E.4.3.3](hito-e-4-3-3-validacion-ci.md)

## Continuidad

Effic Work es el nombre comercial definitivo. La versión pública 0.6.0 usa SQLite v13 y Windows 11 x64 con Microsoft Edge WebView2 Runtime Evergreen. La firma Tauri permanece bajo custodia local de Mauricio. La rama main mantiene la infraestructura estable y dev/poc-0.5 sigue como rama de trabajo hasta acordar el siguiente ciclo. El código publicado se identifica por la etiqueta de versión.

Para retomar en una conversación nueva, entrar por PROJECT_CONTEXT.md y AGENTS.md. Leer la incidencia activa y la arquitectura pertinente, cotejar el estado de Git y acotar los cambios. Usar CW-Laboratorio, una VM o temporales con datos ficticios. Conservar los límites por raíz, los handles, la identidad física, los bloqueos de puntos de reanálisis y el aislamiento SQLite. Documentar pruebas, riesgos y la aceptación del propietario. CW-012 queda abierta para estudiar alias 8.3 y virgulillas literales. [Contexto](../PROJECT_CONTEXT.md) · [Backlog](backlog.md) · [Protocolo de distribución](distribucion-estable.md)

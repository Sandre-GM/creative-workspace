# Contexto vigente de Effic Work

Actualizado el 29 de diciembre de 2026.

Effic Work organiza trabajo creativo local en Windows 11 x64. Conserva la trazabilidad del encargo y sus entregas aunque los materiales dejen de estar disponibles. El usuario decide sobre la conservación y la retirada física. Producción, entrega, cierre, conservación y disponibilidad local se representan por separado.

El MVP 0.5.0 se publicó para evaluación privada desde `dev/poc-0.5`, etiqueta `v0.5.0`, commit `aa3155136cc71559fc6ec499fcd2f4167ad2c732`, con SQLite v12. La versión pública estable 0.6.0 utiliza SQLite v13. El stack incluye React y TypeScript con White & Gold, Tauri 2 y WebView2, y Rust para comandos y validación de rutas. Implementa espacios por cliente, scopes, encargos, revisiones y trabajos relacionados, historial, entregas HTTPS con verificación manual, inventario y simulación de limpieza. Limpieza 1.0 revalida y abre carpetas en Explorer para revisión humana.

| Entorno | Identificador Tauri | Datos administrativos dentro de su directorio local |
|---|---|---|
| MVP histórico | `org.creativeworkspace.app` | `Operativo/workspace-v12.sqlite3` |
| Estable 0.6.0 | `org.creativeworkspace.app` | `Operativo/workspace-v13.sqlite3` |
| Desarrollo | `org.creativeworkspace.dev` | `Operativo/workspace-v13.sqlite3` |
| Laboratorio | `org.creativeworkspace.lab` | `workspace-v13.sqlite3`, con árbol ficticio propio |
| Aceptación de actualización (D.3) | `org.creativeworkspace.update-acceptance` | `workspace-v13.sqlite3`, con laboratorio ficticio y respaldos propios |
| PoC histórica | `org.creativeworkspace.poc` | Ubicación histórica independiente |

Cada identificador aísla SQLite y el perfil WebView2. Las capacidades experimentales requieren el binario de laboratorio. Las pruebas usan datos ficticios del laboratorio o temporales. React opera por ID. Rust valida cliente, pertenencia, ruta y evidencia dentro de la raíz autorizada. Se preservan vínculos históricos y fechas originales de verificación. Quedan excluidas la eliminación automatizada, las capacidades genéricas de shell o filesystem, y la publicación sin autorización. Las bases, adjuntos y materiales operativos permanecen fuera de Git.

## Colaboración

- **Mauricio, propietario del producto.** Define necesidades, aprueba decisiones, valida mediante su trabajo real y autoriza publicaciones.
- **ChatGPT, planificación e ingeniería.** Analiza necesidades, define soluciones y prioridades, prepara instrucciones para Codex, revisa resultados y mantiene la coherencia del producto.
- **Codex, implementación.** Inspecciona el repositorio, implementa cambios autorizados, prueba, documenta, comunica riesgos y limitaciones y prepara los cambios para publicación.

**Antes de cada intervención, ChatGPT debe indicar de forma destacada el modelo exacto y el nivel de pensamiento recomendado.** Ejemplo: **GPT-6.2 Sol — Bajo**. Selecciona el menor coste compatible con seguridad, calidad y estabilidad. Bajo para documentación, inspecciones focalizadas y cambios simples, medio para implementación moderada, alto para seguridad, concurrencia, migraciones SQLite o lógica compleja y extra alto para problemas arquitectónicos excepcionales. Usa RTK y Codebase Memory MCP cuando aporten valor. Verifica los resultados del grafo en las fuentes y evita lecturas masivas, informes redundantes y validaciones integrales innecesarias.

## Continuidad

- **Último cierre de producto.** E.5 cierra la versión pública 0.6.0. Mauricio aceptó el instalador y verificó en CW-Laboratorio «La versión instalada está al día». CW-001 a CW-011 quedan cerradas funcionalmente. El salto real a una versión posterior tendrá su propia aceptación. [Release](https://github.com/Sandre-GM/creative-workspace/releases/tag/v0.6.0) · [Informe E.5](docs/hito-e-5-cierre.md)
- **Hito A.** Continuidad documental y diagnóstico completados y aceptados tras la primera prueba de campo. [Diagnóstico](docs/hito-a-diagnostico.md).
- **Hito B.** El propietario aceptó CW-001 a CW-004 tras las pruebas manuales en laboratorio. El primer arranque de esta compilación migra una base v12 del mismo perfil mediante una copia validada. [Implementación y validación](docs/hito-b-limpieza.md).
- **Hito B.1.** Lista compacta centrada verticalmente y autorización contextual en la cabecera de la ficha. Ajustes completados y aceptados por el propietario.
- **Hito C.** El propietario complet? la aceptaci?n manual en el laboratorio. Quedaron cerradas funcionalmente CW-005, CW-006, CW-008, CW-009, CW-010 y CW-011. Se aceptaron el portapapeles real en WebView2, las acciones responsivas, el progreso del an?lisis y de las comprobaciones y la confirmaci?n de retirada manual. [Productividad](docs/hito-c-1.md) ? [Progreso](docs/hito-c-2.md) ? [Rendimiento](docs/hito-c-2-1-rendimiento.md) ? [Limpieza](docs/hito-c-2-2-limpieza.md)
- **Hito D.1.** El propietario aprobó preparar el proyecto como código abierto público. Se revisaron las cuatro ramas y dos etiquetas publicadas, la documentación, los metadatos de Git, los avisos de redistribución y la evidencia accesible de Actions y Releases. Antes de cambiar la visibilidad quedan por resolver la exposición de identidades y referencias de campo, la procedencia del icono y la revisión de los adjuntos históricos. CW-007 tiene un diseño documentado con Tauri 2, NSIS por usuario y un manifiesto estable en GitHub Releases. [Informe D.1](docs/hito-d-1-actualizaciones.md)
- **Hito D.2.** Configuración global implementada tras la inicialización, con metadatos del perfil, respaldo documentado y un estado explícito de servicio de actualización no disponible. El prototipo Windows x64 verificó el manifiesto, la descarga de una muestra NSIS con progreso, la firma y el vínculo con la versión. Se ejecuta como una prueba aislada con claves temporales y datos ficticios. La integración posterior se documenta en D.3. [Implementación, evidencia y aceptación](docs/hito-d-2-configuracion.md)
- **Hito D.2.1.** El propietario aceptó visualmente la pantalla de Configuración de D.2. Los controles Nuevo espacio y Configuración ocupan el ancho disponible y comparten altura, con icono y texto centrados. La carpeta administrativa se deriva del perfil efectivo. [Ajuste visual](docs/hito-d-2-configuracion.md#d21--ajuste-visual)
- **Hito D.3.** D.2 y D.2.1 aceptados visualmente por el propietario. Configuración conecta el actualizador oficial con una compilación exclusiva de aceptación. Rust verifica firma y versión, reserva el perfil y valida un respaldo SQLite antes de habilitar la confirmación de NSIS. Se comprobó HTTPS local con confianza temporal y el respaldo de transacciones confirmadas en WAL. La actualización NSIS de 90.0.0 a 90.0.1 conservó los datos ficticios al reabrir. D.3 aprobado técnicamente. [Integración y pruebas](docs/hito-d-3-integracion-actualizador.md)
- **Hito D.4.** Se validaron la transición manual del MVP aislado de v12 a v13, la interrupción real de NSIS y la reparación por reinstalación. El perfil de prueba coteja el registro de Windows antes de consumir el comprobante. Se restauró una copia ficticia en destino vacío. CW-007 espera aceptación definitiva. [Resultados y límites](docs/hito-d-4-validacion-actualizaciones.md)
- **Hito E.1.** D.4 aprobado técnicamente. La revisión contrastó la privacidad del historial y de los archivos locales, inventarió los cuatro adjuntos históricos y documentó los avisos para el candidato. Quedan decisiones sobre identidad, referencias de campo, contenido de adjuntos, derechos del icono y configuración administrativa de GitHub. La versión comercial sigue siendo 0.5.0 y se propone 0.6.0. [Decisiones de publicación](docs/hito-e-1-preparacion-publica.md)
- **Hito E.1.2.** Integrada la marca Effic Work con los diseños de Mauricio. La versión del código sigue en 0.5.0 y SQLite en v13. El empaquetado conserva el identificador y las rutas administrativas. 0.6.0 queda aprobada como siguiente versión, sujeta a la aceptación del candidato. [Identidad y validación](docs/hito-e-1-2-identidad-visual.md)
- **Hito E.2.** Mauricio aceptó el candidato 0.6.0 tras instalarlo sobre 0.5.0 en su cuenta Windows de pruebas. Se conservaron sus encargos. SQLite v13. [Resultados](docs/hito-e-2-candidato-0.6.0.md)
- **Hito E.3.** Preparados los textos de NSIS, el icono de escritorio, el canal estable opcional y la firma local por el propietario. El paquete E.2 sigue sin actualizador activo. [Firma y pruebas](docs/hito-e-3-firma-distribucion.md)
- **Hito E.3.1.** Mauricio autorizó consolidar D y E en la rama privada `dev/poc-0.5` y aportó la clave pública de Tauri Updater. Se incorpora a la configuración estable de 0.6.0. La firma local queda a cargo de Mauricio. [Consolidación y firma](docs/hito-e-3-firma-distribucion.md#consolidación-e31)
- **Hito E.4.1.** Los cuatro adjuntos históricos coincidieron con las huellas de E.3. El instalador 0.5.0 contiene rutas de compilación con un identificador personal y debe seguir privado hasta una decisión autorizada. Se documentaron la procedencia de ambas identidades visuales, los avisos y el alcance de las fuentes MPL. [Revisión de distribución](docs/hito-e-4-1-revision-distribucion.md)
- **Hito E.4.2.** Mauricio acepta la exposición del identificador de compilación histórico y conserva todo el historial y el NSIS anterior. Se prepara 0.6.0 en main privada con firma local posterior, MIT y SQLite v13. [Revisión estable](docs/hito-e-4-2-distribucion-definitiva.md)
- **Resultado estable.** main privada en `e6f08ffe51d98f4be1721512103cb0d9cd212d43`. NSIS 0.6.0 inspeccionado y preparado para la firma personal. [Huellas y comprobaciones](docs/hito-e-4-2-distribucion-definitiva.md#resultado-del-paquete-estable)
- **E.4.2.1.** El único EXE de v0.5.0 se retiró de GitHub tras verificar el respaldo local. La distribución estable 0.6.0 usa WebView2 existente y comprueba el requisito antes de instalar. [Informe](docs/hito-e-4-2-1-webview2.md)
- **E.4.3.** Mauricio aceptó el paquete firmado en CW-Laboratorio. Se verificaron firma, manifiesto y huellas. [Informe previo a publicación](docs/hito-e-4-3-publicacion-estable.md)

- **Siguiente ciclo.** Trabajar desde dev/poc-0.5 hasta acordar la rama del próximo ciclo. main es la rama estable del repositorio público Sandre-GM/creative-workspace. La etiqueta v0.6.0 identifica el producto publicado. En una conversación nueva, revisar este contexto, AGENTS.md, el backlog y el informe E.5. Acordar el alcance, probar con datos ficticios, registrar evidencias y obtener la aceptación de Mauricio antes de publicar otra versión. [Procedimiento de distribución](docs/distribucion-estable.md)

[README del producto](README.md) · [Reglas de trabajo](AGENTS.md) · [Validación Windows](docs/validacion-windows.md)

## C.2.1 · Rendimiento y rutas externas · 14 de diciembre de 2026

La primera prueba de campo terminó sobre 29,4 GiB con ocho omisiones y el candidato bloqueado. La repetición del propietario confirmó la mejora de rendimiento y visibilidad del análisis. Las esperas observadas después en autorización y apertura motivaron CW-011. El rendimiento es un requisito fundamental junto con la seguridad, estabilidad y usabilidad. En almacenamiento, persistencia, arranque y operaciones masivas se mide el trabajo costoso y se evita repetirlo cuando las garantías permiten reutilizar resultados. [Mediciones y protocolo de repetición](docs/hito-c-2-1-rendimiento.md)


**E.4.3.1.** GitHub confirmó permisos de lectura y aprobación automática de PR desactivada. Se verificaron los cinco adjuntos del borrador y la etiqueta v0.6.0 apunta al SHA aprobado. Tras la apertura, comprobar reglas de main y el entorno firma-estable, y ejecutar el workflow antes de publicar. [Informe](docs/hito-e-4-3-publicacion-estable.md#cierre-administrativo-e431)

**E.4.3.2.** Repositorio público. Se reprodujeron los 34 fallos de Actions con un alias temporal 8.3. La suite local pasó con rutas largas. Pendiente confirmar TMP y TEMP en CI y validar el SHA original antes de publicar. [Diagnóstico](docs/hito-e-4-3-2-diagnostico-actions.md)

**E.4.3.3.** GitHub confirmó el alias 8.3 en TMP y TEMP. Con un temporal largo validado, pasaron 91 pruebas npm y 116 Rust, con 13 ignoradas preexistentes. Compilación estable sin firma satisfactoria sobre el SHA aprobado. El borrador sigue sin publicar. Compatibilidad de rutas en CW-012. [Validación](docs/hito-e-4-3-3-validacion-ci.md)

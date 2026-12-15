# Contexto vigente de Creative Workspace

Actualizado el 14 de diciembre de 2026.

Creative Workspace organiza trabajo creativo local en Windows 11 x64. Conserva la trazabilidad del encargo y sus entregas aunque los materiales dejen de estar disponibles. El usuario decide sobre la conservación y la retirada física. Producción, entrega, cierre, conservación y disponibilidad local se representan por separado.

El MVP 0.5.0 se publicó para evaluación privada desde `dev/poc-0.5`, etiqueta `v0.5.0`, commit `aa3155136cc71559fc6ec499fcd2f4167ad2c732`, con SQLite v12. El código del Hito B utiliza SQLite v13. El stack incluye React y TypeScript con White & Gold, Tauri 2 y WebView2, y Rust para comandos y validación de rutas. Implementa espacios por cliente, scopes, encargos, revisiones y trabajos relacionados, historial, entregas HTTPS con verificación manual, inventario y simulación de limpieza. Limpieza 1.0 revalida y abre carpetas en Explorer para revisión humana.

| Entorno | Identificador Tauri | Datos administrativos dentro de su directorio local |
|---|---|---|
| MVP instalado | `org.creativeworkspace.app` | `Operativo/workspace-v12.sqlite3` |
| Desarrollo (Hito B) | `org.creativeworkspace.dev` | `Operativo/workspace-v13.sqlite3` |
| Laboratorio (Hito B) | `org.creativeworkspace.lab` | `workspace-v13.sqlite3`, con árbol ficticio propio |
| PoC histórica | `org.creativeworkspace.poc` | Ubicación histórica independiente |

Cada identificador aísla SQLite y el perfil WebView2. Las capacidades experimentales requieren el binario de laboratorio. Las pruebas usan datos ficticios del laboratorio o temporales. React opera por ID. Rust valida cliente, pertenencia, ruta y evidencia dentro de la raíz autorizada. Se preservan vínculos históricos y fechas originales de verificación. Quedan excluidas la eliminación automatizada, las capacidades genéricas de shell o filesystem, y la publicación sin autorización. Las bases, adjuntos y materiales operativos permanecen fuera de Git.

## Colaboración

- **Mauricio, propietario del producto.** Define necesidades, aprueba decisiones, valida mediante su trabajo real y autoriza publicaciones.
- **ChatGPT, planificación e ingeniería.** Analiza necesidades, define soluciones y prioridades, prepara instrucciones para Codex, revisa resultados y mantiene la coherencia del producto.
- **Codex, implementación.** Inspecciona el repositorio, implementa cambios autorizados, prueba, documenta, comunica riesgos y limitaciones y prepara los cambios para publicación.

**Antes de cada intervención, ChatGPT debe indicar de forma destacada el modelo exacto y el nivel de pensamiento recomendado.** Ejemplo: **GPT-6.2 Sol — Bajo**. Selecciona el menor coste compatible con seguridad, calidad y estabilidad. Bajo para documentación, inspecciones focalizadas y cambios simples, medio para implementación moderada, alto para seguridad, concurrencia, migraciones SQLite o lógica compleja y extra alto para problemas arquitectónicos excepcionales. Usa RTK y Codebase Memory MCP cuando aporten valor. Verifica los resultados del grafo en las fuentes y evita lecturas masivas, informes redundantes y validaciones integrales innecesarias.

## Continuidad

- **Último cierre de producto.** H5.8-C aceptó definitivamente el MVP 0.5.0 tras H5.7 y las comprobaciones de distribución de H5.8. Los informes originales se conservan como artefactos locales excluidos de Git. La [guía de instalación](docs/instalacion.md) y [Arquitectura](docs/arquitectura.md) documentan la referencia compartida.
- **Hito A.** Continuidad documental y diagnóstico completados y aceptados tras la primera prueba de campo. [Diagnóstico](docs/hito-a-diagnostico.md).
- **Hito B.** El propietario aceptó CW-001 a CW-004 tras las pruebas manuales en laboratorio. El primer arranque de esta compilación migra una base v12 del mismo perfil mediante una copia validada. [Implementación y validación](docs/hito-b-limpieza.md).
- **Hito B.1.** Lista compacta centrada verticalmente y autorización contextual en la cabecera de la ficha. Ajustes completados y aceptados por el propietario.
- **Hito C.** El propietario complet? la aceptaci?n manual en el laboratorio. Quedaron cerradas funcionalmente CW-005, CW-006, CW-008, CW-009, CW-010 y CW-011. Se aceptaron el portapapeles real en WebView2, las acciones responsivas, el progreso del an?lisis y de las comprobaciones y la confirmaci?n de retirada manual. [Productividad](docs/hito-c-1.md) ? [Progreso](docs/hito-c-2.md) ? [Rendimiento](docs/hito-c-2-1-rendimiento.md) ? [Limpieza](docs/hito-c-2-2-limpieza.md)
- **Siguiente intervenci?n prevista.** Hito D, configuraci?n y actualizaciones. El Hito E conserva la validaci?n integral de regresiones, recuperaci?n y distribuci?n, incluida la desconexi?n real de un volumen y la interrupci?n de una actualizaci?n NSIS. La versi?n comercial sigue siendo 0.5.0. [Backlog y roadmap](docs/backlog.md).

[README del producto](README.md) · [Reglas de trabajo](AGENTS.md) · [Validación Windows](docs/validacion-windows.md)

## C.2.1 · Rendimiento y rutas externas · 14 de diciembre de 2026

La primera prueba de campo terminó sobre 29,4 GiB con ocho omisiones y el candidato bloqueado. La repetición del propietario confirmó la mejora de rendimiento y visibilidad del análisis. Las esperas observadas después en autorización y apertura motivaron CW-011. El rendimiento es un requisito fundamental junto con la seguridad, estabilidad y usabilidad. En almacenamiento, persistencia, arranque y operaciones masivas se mide el trabajo costoso y se evita repetirlo cuando las garantías permiten reutilizar resultados. [Mediciones y protocolo de repetición](docs/hito-c-2-1-rendimiento.md)

# Hito E.1 · Preparación para apertura pública

15 de diciembre de 2026. D.4 aprobado técnicamente. La versión vigente es 0.5.0 y **0.6.0** es la propuesta para la primera versión estable, sujeta a aprobación. El código de desarrollo usa SQLite v13. CW-007 sigue pendiente de aceptación en distribución de producción. [D.1](hito-d-1-actualizaciones.md) · [D.4](hito-d-4-validacion-actualizaciones.md)

## Privacidad del historial y del candidato

GitHub confirmó que el repositorio es privado, que `main` es la rama predeterminada y que las cuatro ramas coinciden con las referencias de seguimiento locales. La revisión reutilizó el inventario de objetos de D.1 y verificó los metadatos en los 39 commits alcanzables desde esas ramas y las dos etiquetas locales. Aparecen dos combinaciones de nombre y dirección en cada rol de autor, committer y tagger. En cada rol una corresponde a datos de ejemplo y otra no está identificada como dirección de ejemplo ni de privacidad. Los commits incluyen fechas y husos horarios. Las etiquetas anotadas añaden identidad y fecha de quien etiqueta. Si se hacen públicas esas referencias, esos datos quedarán disponibles en los objetos Git, aunque se cambie la configuración de correo o el texto actual. El identificador de la cuenta propietaria también figura en la URL del repositorio. No se incluyen valores personales en este informe. [Configuración del correo de GitHub](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address)

| Categoría | Evidencia y tratamiento |
| --- | --- |
| Referencias genéricas | El contexto, el backlog, el diagnóstico A y los informes C.2 y C.2.1 mencionan evaluación, observaciones de campo y tipos de incidencias. Conservar los resúmenes que el propietario confirme que pueden difundirse. Distinguirlos de los ensayos sintéticos de C.2.1 y C.2.2. |
| Nombre de cliente | No se confirmó ninguno en el alcance de D.1 y la revisión dirigida. El nombre personal de colaboración en el backlog merece una decisión de exposición aparte. Si el propietario reconoce un cliente en un alias o en un ejemplo, mantener el original privado y anonimizar la versión pública. |
| Información administrativa | El backlog y los informes recopilan incidencias, decisiones de conservación, circunstancias de evaluación y comparativas de rendimiento. Parte son escenarios genéricos y parte deriva del uso privado. Conservar reglas técnicas y pruebas ficticias. Revisar detalles que permitan atribuir una situación a una persona o encargo. |
| Ruta local identificable | No se detectaron rutas nominales de perfil en el alcance comprobado. Variables de entorno, nombres de perfil Tauri y rutas relativas ficticias son documentación técnica. Verificar también adjuntos y logs. |
| Enlace privado | No se confirmó un enlace privado activo en el código o documentación revisados. Los ejemplos con enlaces reservados pueden conservarse. Si los adjuntos contienen enlaces privados, mantenerlos restringidos y revocar accesos cuando corresponda. |
| Información potencialmente confidencial | Contexto de uso real, circunstancias de trabajo y mediciones atribuidas pueden identificar indirectamente a un evaluador o cliente. Revisar conjuntamente los pasajes señalados en D.1 y decidir qué queda privado. |
| Material creativo | El inventario previo encontró iconos y fuentes. No identificó entregables de clientes en los objetos examinados. Los adjuntos y sus destinos siguen fuera de esa conclusión. |

Se revisaron los 39 archivos locales modificados o sin seguimiento iniciales, incluidos código, documentación, lockfiles, pruebas y workflow de D. Los patrones cubrieron cabeceras de claves privadas, credenciales comunes, secretos literales, URL con credenciales, enlaces compartidos conocidos, rutas nominales y cabeceras o extensiones de bases y artefactos. Cero coincidencias en ese conjunto. La lectura dirigida confirmó que los scripts generan claves y certificados en temporales, que el servidor de aceptación usa HTTPS de loopback y que las superposiciones generadas están fuera de Git. Las configuraciones versionables carecen de clave de producción. La URL de Releases prevista figura en el generador y las guías. El workflow local tiene permiso de lectura y crea una clave efímera. Rust obtiene el directorio administrativo del perfil efectivo. El ensayo D.4 describe perfiles y datos ficticios. Con esta evidencia, el delta revisado no incluye claves privadas ni bases de instalaciones reales. El análisis de patrones no cubre secretos ofuscados, referencias no listadas ni superficies privadas de GitHub. Antes de abrir, ejecutar un escaneo especializado sobre las referencias que finalmente se expondrán y resolver sus hallazgos. Borrar un párrafo del árbol actual no lo elimina de los commits anteriores.

## Adjuntos de v0.5.0

Se verificaron metadatos de la publicación preliminar y la presencia de SHA-256 declarados por GitHub para los cuatro adjuntos. Los endpoints por ID devolvieron metadatos. Las cuatro URL de descarga devolvieron 404 con el conector. Los nombres y tamaños de esta tabla identifican los artefactos. Su contenido, procedencia exacta y derecho de redistribución quedan pendientes. [Publicación privada v0.5.0](https://github.com/Sandre-GM/creative-workspace/releases/tag/v0.5.0)

| Adjunto y tamaño | Finalidad aparente y comprobación autorizada |
| --- | --- |
| `Creative.Workspace_0.5.0_x64-setup.exe` · 298 916 767 bytes | Instalador NSIS x64 de la evaluación privada. Verificar SHA-256, vincular a etiqueta y compilación de origen, comprobar Authenticode e inventariar estáticamente el contenido en una VM. Buscar rutas nominales, bases, material de trabajo y credenciales. Revisar icono, licencias, avisos, fuentes cubiertas y el redistribuible WebView2 exacto. Su tamaño y nombre no acreditan el contenido. |
| `Guia-instalacion-y-recuperacion.md` · 7 107 bytes | Documentación de instalación y recuperación. Cotejar con la guía de la etiqueta, verificar autoría y licencia y revisar rutas, capturas, adjuntos y enlaces privados antes de conservarla. |
| `Notas-de-aceptacion.md` · 1 279 bytes | Documentación de evaluación. Revisar nombres, casos, métricas, referencias a clientes y destinos de enlaces. Conservar públicamente solo material autorizado. |
| `SHA256SUMS.txt` · 106 bytes | Documento de integridad. Comparar nombres y hashes con las descargas verificadas y revisar que carezca de rutas nominales y metadatos privados. Un checksum válido no acredita derechos ni procedencia. |

El propietario puede abrir la release con su cuenta autorizada, descargar a un área privada y contrastar `Get-FileHash -Algorithm SHA256` con los digest de GitHub y el archivo de sumas. Inspeccionar los textos sin seguir enlaces ajenos y el instalador sin ejecutarlo sobre un entorno real. Hasta completar la inspección, mantener la release histórica privada. La decisión de conservar o retirar adjuntos requiere autorización posterior.

## Icono

El commit `8e405ec` incorporó juntos `src-tauri/icons/icon.png` e `icon.ico`. La arquitectura lo describe como original. La búsqueda en las referencias disponibles encontró solo esos dos archivos gráficos, sin un editable SVG, AI, PSD, FIG o XCF, crédito específico, licencia del icono ni autorización independiente. El commit acredita la incorporación técnica. Su autoría de Git no prueba la creación de la obra. La licencia MIT general del proyecto tampoco acredita derechos sobre un recurso de procedencia desconocida.

**Pregunta para el propietario.** ¿Quién creó el icono y a partir de qué archivo o recurso? Aporta el original o el enlace de procedencia y la licencia o permiso escrito que cubra su redistribución pública, incluida la incorporación en instaladores. Si el derecho no se acredita, decidir por separado qué hacer con el icono y sus copias históricas antes de abrir. Se conserva la identidad visual actual.

## Licencias y avisos

La revisión comparó `cargo tree` bloqueado y sin red para Windows x64 en `distribution` y `update-acceptance`, consultó `cargo metadata` y los avisos de crates locales, y leyó el lockfile de npm, el generador y la configuración de recursos. El actualizador aún pertenece al perfil de aceptación. La presencia de un paquete en el grafo no acredita su inclusión en el ejecutable final. [Inventario y controles de redistribución](avisos-distribucion.md)

El empaquetado actual incorpora MIT, `public/licenses` y el inventario generado mediante `distribution-notices.mjs`. El generador calcula el grafo de distribución y no incluiría por esa sola modalidad las nuevas dependencias opcionales del actualizador. E.2 debe alinear el generador con las características del binario candidato. Los cinco crates MPL ya estaban presentes en D.1. El nuevo grafo añade, entre otros, `tauri-plugin-updater 2.14.1`, `reqwest 0.13.5`, `rustls 0.23.49`, `rustls-webpki 0.103.17`, `ring 0.17.14` y `minisign-verify 0.3.2`. Conservar todas las obligaciones aplicables, en especial las licencias y atribuciones múltiples de ring. La guía cubre las diferencias entre avisos del código y del instalador. El cumplimiento del instalador queda por validar sobre el artefacto real de E.2.

## GitHub

| Área | Verificación y acción del propietario |
| --- | --- |
| Visibilidad y ramas | Privado, rama predeterminada `main` y cuatro ramas listadas. La API devuelve `protected: false` en esas ramas. En **Settings → General** confirmar visibilidad y rama predeterminada. En **Branches** y **Rules → Rulesets** verificar protecciones, revisión de PR, permisos de bypass y protección de etiquetas estables. La consulta de protección detallada devolvió 403 y la de rulesets devolvió 403 con restricción del plan o visibilidad. |
| Actions y permisos | Cero ejecuciones y cero artefactos visibles por las colecciones. La configuración general de workflows quedó fuera del acceso del conector. En **Settings → Actions → General** revisar acciones permitidas, token de solo lectura por defecto, aprobación de contribuciones externas, credenciales de PR y retención de logs. Verificar ejecuciones, logs, cachés y artefactos que puedan quedar expuestos. |
| Secretos y entornos | Sin verificación administrativa. En **Settings → Secrets and variables → Actions** inventariar nombres, ámbito y acceso sin mostrar valores. En **Environments** revisar ramas o etiquetas autorizadas, responsables, aprobación y bypass antes de configurar firma o publicación. |
| Colaboradores y contribuciones | Sin listado autorizado de colaboradores. En **Manage access** revisar usuarios, invitaciones y privilegios. Acordar revisión externa por PR, reglas de licencia, reporte privado de vulnerabilidades y ejemplos ficticios sin datos de clientes. |
| Releases y adjuntos | Inventario comprobado de v0.5.0. Revisar además textos, borradores, incidencias, enlaces y demás artefactos históricos visibles desde una cuenta propietaria. |

La configuración se deja para revisión del propietario. [Cambio de visibilidad y efectos](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)

## Decisiones del propietario

| Decisión | Situación y riesgo | Recomendación y acción | Bloquea |
| --- | --- | --- | --- |
| Identidad en Git | El historial incluye identidad histórica. Su exposición acompañaría a las referencias públicas. | Obtener conformidad de las personas afectadas antes de abrir el historial existente. Si no la hay, aprobar por separado un árbol público revisado con historial independiente. Usar correo de privacidad en futuras contribuciones. | Apertura del repositorio actual. |
| Referencias a clientes y casos | Los relatos de campo pueden identificar por contexto. | Aprobar la difusión de pasajes genéricos y acordar qué información debe quedar privada o sustituirse por ejemplos ficticios. Incluir el historial en la decisión. | Apertura mientras siga pendiente la revisión de información atribuible. |
| Adjuntos históricos | Cuatro adjuntos identificados, contenido sin comprobar. | Inspeccionarlos y autorizar cuáles se conservan públicos o se mantienen privados. | Apertura del repositorio actual mientras los adjuntos se expongan con él. |
| Icono | Procedencia y licencia sin acreditar. | Aportar evidencia o decidir por separado el tratamiento del recurso y del historial. | Apertura y distribución del material que lo contiene. |
| MIT | Texto presente para el código propio y apertura aprobada conceptualmente. | Mantener MIT y confirmar la facultad de licenciar contribuciones históricas. | Solo si quedan derechos sin aclarar. |
| Obligaciones de terceros | Avisos base presentes. Cobertura del candidato por verificar. | Conservar licencias aplicables y verificar fuentes exactas MPL, WebView2 y contenido efectivo en E.2. | Sí para distribuir el instalador si falta algún requisito. |
| Custodia de claves | Sin clave de producción configurada. | Designar responsable, copia de recuperación, rotación y acceso del entorno protegido. | Lanzamiento con actualizador. |
| Authenticode | Decisión pendiente. | Decidir si se firma con certificado de código y el responsable. Si se aprueba, firmar antes de la firma Tauri. | Condicionado a la política del propietario. |
| Rama estable | `main` es predeterminada. El trabajo está en `dev/poc-0.5`. | Aprobar rama, SHA, reglas y responsables de publicación. | Publicación estable. |
| Versión 0.6.0 | Propuesta. La comercial es 0.5.0. | Aprobar número y alcance de la versión antes de fechar el candidato. | Publicación de 0.6.0. |
| Momento de apertura | Privacidad, derechos y administración pendientes. | Autorizar la visibilidad en un paso separado después del cierre de los bloqueos. Coordinar la disponibilidad del instalador con sus propias verificaciones. | Apertura pública. |

## Entrada a E.2 y validación de E.1

Tras la revisión del propietario, aprobar alcance y versión y resolver los bloqueos de privacidad y derechos que afecten al candidato. E.2 debe construir un candidato privado ligado a un SHA, revisar su carga útil, cotejar avisos y fuentes exactas, verificar firma y manifiesto, y completar la regresión de instalación, transición desde 0.5.0, actualización, recuperación y desconexión real de volumen. Separar la aprobación técnica de CW-007 de la autorización para publicar. [Recorrido D.4](hito-d-4-validacion-actualizaciones.md)

E.1 es una intervención documental. Verificaciones mediante Git, conector de lectura, inspección del código y metadatos de dependencias, enlaces y diferencias. No requiere construir un instalador ni ejecutar suites funcionales. La revisión del propietario cierra esta intervención antes de E.2.

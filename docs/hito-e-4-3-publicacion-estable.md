# E.4.3 · Verificación previa de Effic Work 0.6.0

## Aceptación y paquete

Mauricio confirma la firma personal y la instalación en CW-Laboratorio. Pasaron las pruebas funcionales y visuales, se conservaron los encargos y se aceptaron los iconos. La consulta mostró servicio no disponible con el repositorio privado y sin Release 0.6.0. Esta aceptación manual procede del propietario.

Se verificó main local y remota en `94ae17c0866ef472bf2553ca44bb9a516fb3a6fb`. npm, Cargo y Tauri indican 0.6.0. El paquete privado en `C:/Development/effic-work-release-review/v0.6.0-webview2-existente/paquete/v0.6.0` contiene cinco archivos. El EXE firmado con firma lateral tiene 6.530.315 bytes y coincide byte por byte con el binario inspeccionado en E.4.2.1. Su SHA-256 es `a95e9fbb1643aa0bb45dfd6de1db5ee9c30f3774aa895679fb928e088f13e360`.

La comprobación Ed25519 verificó los bytes, el nombre original y la versión con stable.pub. latest.json coincide con la firma lateral, las notas, la versión, la fecha ISO y la plataforma windows-x86_64. Declara la URL exacta del activo. Se recalcularon las cuatro huellas de SHA256SUMS.txt. Las notas resumen novedades, Windows 11 x64, WebView2 Evergreen y la transición manual desde 0.5.0. [URL prevista del instalador](https://github.com/Sandre-GM/creative-workspace/releases/download/v0.6.0/Creative-Workspace_0.6.0_x64-setup.exe)

La revisión de patrones sobre los adjuntos de texto y el historial local no detectó marcadores de credenciales. La igualdad del EXE enlaza con la revisión estática anterior. Esa revisión cotejó avisos y las cinco fuentes MPL. 0.6.0 usa el runtime existente. La release histórica conserva la etiqueta y los tres textos, con el EXE retirado. Los pendientes sobre identidades, referencias de campo y facultad de licenciar contribuciones históricas siguen por confirmar. [E.1](hito-e-1-preparacion-publica.md#decisiones-del-propietario) · [E.4.2.1](hito-e-4-2-1-webview2.md) · [Avisos](avisos-distribucion.md)

## GitHub y decisión

| Verificación | Resultado |
| --- | --- |
| Visibilidad y permisos | Privado, main predeterminada, acceso administrativo y de escritura confirmado. La consulta de colaboradores directos devolvió un administrador. |
| Protección | main figura sin protección efectiva. Los endpoints de protección y rulesets devuelven HTTP 403. |
| Actions | Habilitado. Permisos predeterminados del token de lectura. El ajuste de aprobación de pull requests está habilitado. Política permite todas las Actions sin exigir SHA a nivel de repositorio. |
| Workflow estable | Registrado y activo, con cero ejecuciones. La revisión del YAML confirma disparo manual, condición de main y SHA, permisos de lectura y acciones fijadas por SHA. |
| Entorno y secretos | firma-estable devuelve HTTP 404. Cero secretos de Actions a nivel de repositorio. El estado de protecciones del entorno no quedó acreditado. |
| Releases | Solo v0.5.0, con sus tres adjuntos documentales. La etiqueta v0.6.0 está ausente. |

La preparación de etiqueta y borrador queda detenida por los pendientes de protección, Actions y revisión histórica. Confirmar la configuración de Settings → Actions → General y desactivar Allow GitHub Actions to create and approve pull requests según la política acordada. Revisar la regla aplicable a main en Settings → Rules → Rulesets o Settings → Branches. La disponibilidad depende del plan y la visibilidad. Confirmar el entorno firma-estable y aportar evidencia de validación del workflow. El workflow actual compila un artefacto aparte, por lo que no se disparó en esta revisión. El binario aceptado, el repositorio privado y el archivo local JobRequest conservan su estado. [Rulesets en GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)

## Comprobaciones pendientes tras la autorización

Una vez resueltos los bloqueos, crear v0.6.0 sobre el SHA verificado y preparar el borrador con el EXE, su .sig, latest.json, notas.md y SHA256SUMS.txt. Tras verificar esos adjuntos, Mauricio podrá cambiar la visibilidad en Settings → General → Danger Zone → Change repository visibility, comprobar las reglas efectivas y publicar el borrador como estable y latest.

Tras publicar, verificar acceso anónimo al repositorio, descargar latest.json por HTTPS y cotejarlo con el manifiesto aprobado. Descargar el EXE y la firma, comprobar SHA-256 y verificar la firma con stable.pub. Mauricio comprobará desde CW-Laboratorio que 0.6.0 informa que no hay actualización posterior. Estas verificaciones públicas siguen pendientes. [Canal oficial](https://github.com/Sandre-GM/creative-workspace/releases/latest/download/latest.json)

## Cierre administrativo E.4.3.1

GitHub confirmó permisos de lectura y aprobación automática de PR desactivada. Se verificaron los cinco adjuntos del borrador y la etiqueta v0.6.0 apunta al SHA aprobado. Tras la apertura, comprobar reglas de main y el entorno firma-estable, y ejecutar el workflow antes de publicar. [Borrador](https://github.com/Sandre-GM/creative-workspace/releases/tag/untagged-9d12cb3ccfdae8e0e99f)

La revisión encontró 30 commits con la identidad del propietario y 15 con la identidad genérica del proyecto y un correo de ejemplo. Los mismos nombres figuran como confirmadores. No aparecen coautores declarados ni un tercero identificable en los metadatos. Estos datos documentan atribución técnica. No se identificó un derecho pendiente que impida preparar el borrador. Mauricio ratificó MIT, los recursos gráficos, la publicación del historial y las referencias técnicas, los adjuntos históricos vigentes, la firma local y el aplazamiento de Authenticode.

Los SHA-256 de los cinco adjuntos devueltos por GitHub coinciden con el paquete local. El repositorio sigue privado y la release sigue en borrador. El resultado de Actions será evidencia separada del paquete firmado.

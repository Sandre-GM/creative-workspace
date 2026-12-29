# E.4.2 · Effic Work 0.6.0 para Windows 11 x64

## Alcance y autorización

Mauricio conserva todo el historial y el instalador v0.5.0, acepta el identificador personal en las rutas de compilación históricas y mantiene MIT. El repositorio sigue privado. La firma de Tauri corresponde al propietario en local. Authenticode queda aplazado. Se mantienen CreativeWorkspace.exe, org.creativeworkspace.app y SQLite v13. Se conserva la migración desde v12 aceptada en [E.2](hito-e-2-candidato-0.6.0.md).

El propietario informa que revisó colaboradores y secretos, configuró permisos predeterminados de lectura en Actions, desactivó la creación y aprobación automáticas de PR y creó una regla para main. Comprobar su aplicación real al abrir, así como permisos de etiquetas, publicación y entornos. Mantener fuera de GitHub las credenciales de firma.

## Revisión estable

La base privada de main `b82bfd357ea3023139e43d280dd589bc20236b1c` es antecesora de desarrollo `29cb1eae71e970f7f6fca7b8f658d546245522ce` por 37 commits. Avanzar sin reescritura con la consolidación documental y el aviso de WebView2. Excluir la edición local de JobRequest. El SHA de construcción se fija al publicar main. El registro posterior en desarrollo y el archivo externo build.txt identifican la revisión exacta sin alterar el commit compilado.

En copia limpia de main usar npm.cmd ci, las regresiones de Node salvo los dos casos que crean claves, cargo test --locked --manifest-path src-tauri/Cargo.toml y node scripts/stable-build.mjs. Inspeccionar el NSIS sin instalarlo. Conservar la huella independiente y los [avisos y fuentes](avisos-distribucion.md). El [informe E.4.1](hito-e-4-1-revision-distribucion.md) conserva la evidencia histórica.

## Firma y ensayo

1. Revisar personalmente el binario, build.txt (SHA Git, espacio y SHA-256), las notas UTF-8 y las copias de seguridad de la clave. Seguir el [procedimiento de E.3](hito-e-3-firma-distribucion.md#preparación-y-firma-de-una-versión-estable) en PowerShell 7 desde la copia limpia, con prepare-stable.ps1 y los valores aprobados por separado. No compartir contraseña ni clave.
2. Exigir salida correcta de la verificación de firma, nombre y versión. Comparar el SHA-256 del EXE de v0.6.0 con el original y comprobar todas las entradas de SHA256SUMS.txt. Cotejar latest.json, firma lateral, URL HTTPS y windows-x86_64. La firma Tauri es externa. Windows puede advertir de editor desconocido.
3. En Windows 11 x64 aislado usar una instantánea de prueba y datos ficticios. Probar instalación limpia sin WebView2 en una VM y sustitución manual desde 0.5.0 en el usuario de pruebas. Si está E.2, reinstalar manualmente la misma versión. Solo el primer recorrido desde 0.5.0 valida la migración. Comprobar textos, iconos de escritorio e Inicio, destino y reapertura, encargos y vínculos, conservación de v12 al migrar y persistencia en v13. No tocar la cuenta operativa.
4. Comprobar en Configuración la versión y el canal, observar que no hay consulta de actualización al arrancar y solicitarla manualmente. Un fallo con el repositorio privado debe permitir continuar. Restaurar la instantánea ante incidencias. CW-007 requiere después una actualización real a versión superior firmada por el canal oficial.

## Antes de abrir

Resolver la aceptación de términos de WebView2 para ambas descargas y comunicar el acceso histórico a fuentes MPL. Confirmar derechos de contribuciones y alcance de los datos históricos de [E.1](hito-e-1-preparacion-publica.md#decisiones-del-propietario). La decisión sobre rutas personales no sustituye esas obligaciones. E.4.3 requiere autorización posterior. Sin etiqueta, Release ni cambio de visibilidad en esta fase.

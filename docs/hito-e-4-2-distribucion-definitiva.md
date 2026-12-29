# E.4.2 · Effic Work 0.6.0 para Windows 11 x64

El paquete de este informe se conserva como evidencia. [E.4.2.1](hito-e-4-2-1-webview2.md) documenta el paquete vigente y sustituye el comando de firma que figura aquí.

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

## Resultado del paquete estable

Se avanzó main por fast-forward. GitHub privado y el HEAD del árbol limpio de main coincidieron en `e6f08ffe51d98f4be1721512103cb0d9cd212d43`. La edición local de JobRequest quedó fuera de ambos commits. Este cierre documental posterior pertenece solo a desarrollo. El árbol de firma permanece en main. No hubo cambios de esquema ni intervención sobre la instalación operativa.

| Objeto | Bytes | SHA-256 |
| --- | ---: | --- |
| Creative Workspace_0.6.0_x64-setup.exe | 301674968 | `f401016d655de32110e4f7f1c72d6b62d1cfee0907ef341f40df93a26ea4714b` |
| CreativeWorkspace.exe dentro de NSIS | 16924672 | `c17de9bc2ff944b04df8435e4ef38722bba5360457ea1b91411e0953986418a5` |
| Evergreen x64 1.3.329.19 | 295200992 | `3676000d661ef2532b384d985c4e508862f3f7c0426a9e7c66895c28d9f0c8ac` |
| notas.md UTF-8 | 1879 | `90b3a30f79ec38575cac9635b24aad3c6925d5cacd4b35840628cd6dead28743` |

- Windows x64, Node 26.8.1, Rust 1.100.0 MSVC. npm ci, 89 pruebas Node correctas, dos excluidas por generación de claves. Rust bloqueado, 116 correctas, 13 ignoradas por configuración, incluida la prueba gráfica y las mediciones. Diez escenarios de actualización en Edge con IPC ficticio correctos. Compilación estable con stable-build.mjs, TypeScript, Vite y Cargo --locked. Avisos sin fallo sobre esbuild y su script de instalación, directivas de Lucide y sufijo .app en macOS.
- Inspección estática de 29 bloques zlib. Lanzador NSIS x86 con propiedades Effic Work 0.6.0 y carga x64. El binario interno conserva Creative Workspace y difiere del ejecutable suelto únicamente en los tres bytes de identificación del bundle de Tauri (UNK a NSS). Se cotejaron los seis tamaños del icono en ambos PE, el ICO independiente, los vínculos de Inicio y escritorio, el índice 0 de EfficWork.ico y los textos de mantenimiento y desinstalación. Verificación visual real pendiente.
- La clave pública coincide con stable.pub, SHA-256 `3c0f6ba7d22dca864395c146c529ada875e7d77d8986da9836ff92ae8a05ce37`. Perfil e identificador de producción, endpoint HTTPS de GitHub y requisito de versión firmada comprobados en código y compilación. La interfaz lee estado local y solo consulta el canal a petición. El canal real sigue pendiente.
- Sin indicios de rutas personales de compilación, credenciales, privadas, materiales creativos o artefactos de ensayo en el inventario y búsqueda de patrones ASCII y UTF-16LE de los recursos propios. Revisión estática acotada. No se ejecutó el instalador ni se accedió a la privada. Sin Authenticode en el NSIS.
- Se cotejaron cinco DLL de NSIS, once avisos fijos, el índice y las cinco fuentes MPL. WebView2 descargado directamente de Microsoft con firma Microsoft Corporation válida. Se conserva el HTML Evergreen en la carpeta de revisión. La aceptación de términos externos sigue abierta. [Detalle de licencias](avisos-distribucion.md)

## Comando personal

El directorio de revisión contiene main y paquete. Se volvió a verificar la copia y build.txt. Abrir [PowerShell 7](https://learn.microsoft.com/en-us/powershell/scripting/install/install-powershell-on-windows) en una sesión local limpia. pwsh.exe no apareció en PATH durante la revisión. Tras aprobar el paquete y comprobar personalmente los respaldos, usar la ruta prevista en E.3 o ajustar únicamente la ubicación local de la clave si se eligió otra.

```powershell
$base = 'C:\Development\effic-work-release-review\v0.6.0'
Set-Location -LiteralPath "$base\main" -ErrorAction Stop
.\scripts\prepare-stable.ps1 `
  -Revision 'e6f08ffe51d98f4be1721512103cb0d9cd212d43' `
  -Sha256 'f401016d655de32110e4f7f1c72d6b62d1cfee0907ef341f40df93a26ea4714b' `
  -ArtifactDirectory "$base\paquete" `
  -Notes "$base\paquete\notas.md" `
  -PrivateKey "$env:USERPROFILE\.tauri\effic-work\updater.key"
```

La salida esperada es paquete\v0.6.0. Seguir el ensayo anterior solo tras la verificación satisfactoria. La custodia y los respaldos corresponden al propietario.

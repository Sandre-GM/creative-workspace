# E.4.2.1 · WebView2 existente

GitHub conservó v0.5.0, su etiqueta y sus tres adjuntos documentales. Se retiró exclusivamente el EXE tras comprobar la coincidencia de su SHA-256 local y remoto `c3535177d8d3be9529d880be1fd065eea9f0a97d9a19b55681069eaf72923ef3`. La nota identifica el respaldo privado y 0.6.0 como primera distribución pública oficial.

El perfil estable establece webviewInstallMode en skip. La plantilla excluye la sección WebView2 y comprueba en .onInit el registro del runtime, de máquina o de usuario, antes de cualquier cambio de instalación. Si falta, muestra cómo instalarlo directamente desde Microsoft y cancela. En modo silencioso comunica el requisito si hay consola y devuelve código 3. La comprobación no se ejecuta al desinstalar. [Tauri 2](https://v2.tauri.app/distribute/windows-installer/#skipping-installation) · [Detección oficial](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution#detect-if-a-webview2-runtime-is-already-installed)

El instalador de E.4.2 permanece en su carpeta original. Se mantienen los avisos del SDK, las fuentes MPL y la identidad de instalación. SQLite v13, la migración, el perfil WebView2, la configuración del actualizador, su clave pública y las rutas administrativas conservan el código aceptado.

## Resultado y firma personal

Se construyó `94ae17c0866ef472bf2553ca44bb9a516fb3a6fb` con stable-build.mjs. Tauri configura skip y entrega una cadena vacía en install_webview2_mode. Se detectó la diferencia al descomprimir el primer binario y se corrigió la condición en la plantilla. El NSIS definitivo pasa de 301.674.968 a 6.530.315 bytes, una reducción del 97,84 %.

La auditoría estática de 28 bloques comprobó que no se incluye ni descarga el runtime, el aviso de requisito, los textos Effic Work 0.6.0 y los accesos directos. Se cotejaron los seis tamaños de icono en ambos ejecutables, EfficWork.ico, once avisos fijos, el índice, las cinco fuentes MPL y la clave pública. El examen acotado de privacidad no encontró rutas personales, credenciales, claves privadas, datos reales ni recursos de laboratorio. El binario continúa sin Authenticode y sin firma Tauri.

Pasaron las dos pruebas focalizadas de Node y diez escenarios de actualización de interfaz con IPC ficticio. El comprobador NSIS aislado devolvió 0 con el runtime real o una entrada ficticia válida y 3 ante una entrada ausente, vacía o 0.0.0.0. Se reutiliza la evidencia de migración v12 a v13 de E.2 y E.4.2. El código y esquema de migración siguen idénticos. La instalación completa del binario exacto, la reinstalación sobre E.2, la migración desde 0.5.0, la conservación de datos ficticios en Windows y la verificación visual de los accesos quedan para el usuario de pruebas o una VM. El canal oficial espera la publicación autorizada y el ensayo entre versiones firmadas.

Usa PowerShell 7 tras revisar el paquete y confirmar tus respaldos. El archivo build.txt contiene la revisión y la huella. Ajusta únicamente la ruta de la clave si utilizas otra.

```powershell
$base = 'C:\Development\effic-work-release-review\v0.6.0-webview2-existente'
Set-Location -LiteralPath "$base\main" -ErrorAction Stop
.\scripts\prepare-stable.ps1 `
  -Revision '94ae17c0866ef472bf2553ca44bb9a516fb3a6fb' `
  -Sha256 'a95e9fbb1643aa0bb45dfd6de1db5ee9c30f3774aa895679fb928e088f13e360' `
  -ArtifactDirectory "$base\paquete" `
  -Notes "$base\paquete\notas.md" `
  -PrivateKey "$env:USERPROFILE\.tauri\effic-work\updater.key"
```

Quedan pendientes la firma, el ensayo aislado y la comprobación de las decisiones de apertura sobre derechos y referencias del historial y protección efectiva de GitHub. El runtime deja de ser un redistribuible de este paquete. Los avisos del SDK y demás componentes siguen aplicándose.

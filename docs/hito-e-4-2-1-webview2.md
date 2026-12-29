# E.4.2.1 · WebView2 existente

GitHub conservó v0.5.0, su etiqueta y sus tres adjuntos documentales. Se retiró exclusivamente el EXE tras comprobar la coincidencia de su SHA-256 local y remoto `c3535177d8d3be9529d880be1fd065eea9f0a97d9a19b55681069eaf72923ef3`. La nota identifica el respaldo privado y 0.6.0 como primera distribución pública oficial.

El perfil estable establece webviewInstallMode en skip. La plantilla excluye la sección WebView2 y comprueba en .onInit el registro del runtime, de máquina o de usuario, antes de cualquier cambio de instalación. Si falta, muestra cómo instalarlo directamente desde Microsoft y cancela. En modo silencioso comunica el requisito si hay consola y devuelve código 3. La comprobación no se ejecuta al desinstalar. [Tauri 2](https://v2.tauri.app/distribute/windows-installer/#skipping-installation) · [Detección oficial](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution#detect-if-a-webview2-runtime-is-already-installed)

El instalador de E.4.2 permanece en su carpeta original. Se mantienen los avisos del SDK, las fuentes MPL y la identidad de instalación. SQLite v13, la migración, el perfil WebView2, la configuración del actualizador, su clave pública y las rutas administrativas conservan el código aceptado.

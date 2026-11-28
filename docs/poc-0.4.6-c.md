# PoC 0.4.6-C · Limpieza asistida

El laboratorio genera una única candidata. Antes de mostrarla en el Explorador, Rust vuelve a comprobar la selección, la identidad, la huella, el testigo y la copia. El Explorador recibe la selección de un elemento dentro de su contenedor. La acción de enviar a Papelera queda a cargo de la persona. [API de selección de Windows](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/nf-shlobj_core-shopenfolderandselectitems)

La asistencia y las comprobaciones se guardan en el historial existente del laboratorio. La ausencia acredita que falta la entrada original. La restauración exige una ausencia registrada en la misma asistencia y la reaparición de la carpeta y del archivo con sus identidades y contenido originales, además del testigo y la copia. Las sesiones anteriores muestran su historial y una inspección actual de solo lectura. La liberación física figura como **Sin medición**.

## Recorrido local en Windows 11

Desde la raíz del repositorio, abre el laboratorio independiente en tu sesión habitual.

```powershell
npm.cmd run tauri -- dev -- -- --laboratorio-supervisado
```

1. Prepara y analiza el laboratorio ficticio. Verifica que solo **Encargo terminado** ofrece un selector.
2. Selecciona la candidata y usa **Mostrar selección en el Explorador**. Compara la selección con la ruta exacta de la aplicación. Cierra el Explorador sin enviar nada durante el primer intento y pulsa **Comprobar estado de la carpeta**. Debe indicar **Carpeta original presente e íntegra**.
3. Abre de nuevo la misma selección. Envía manualmente solo la candidata ficticia a la Papelera desde el Explorador. Cancela si Windows propone eliminación permanente. Antes de restaurar, pulsa **Comprobar estado de la carpeta**. Debe indicar **Carpeta ausente tras la asistencia** y **Destino sin confirmar**.
4. Usa **Abrir Papelera de Windows**. Identifica la muestra por su nombre completo y su ubicación original y restáurala desde el Explorador. Pulsa **Comprobar estado de la carpeta** y comprueba **Carpeta restaurada y verificada**, SHA-256 y testigo íntegro. El espacio liberado debe seguir como **Sin medición**.
5. Cierra el laboratorio, vuelve a abrirlo y usa **Consultar intentos de sesiones anteriores**. Comprueba que se conservan la asistencia y las observaciones. La consulta puede verificar el estado actual sin modificar el historial anterior.

Las regresiones dirigidas se ejecutan con `cargo test --locked --manifest-path src-tauri/Cargo.toml assisted_ -- --nocapture`. La prueba interactiva `assisted_native_opens_verified_sample_in_explorer` se excluye por defecto. Con `-- --ignored --nocapture` y ese filtro individual, solo abre el Explorador con una muestra ficticia.

## Resultados de esta intervención

- La apertura nativa de la selección pasó con una candidata y una vecina ficticias. El envío y la restauración desde el Explorador forman parte del recorrido manual. La confirmación posterior del usuario se recoge por separado en el [informe consolidado](poc-0.4.6.md).
- Rust aprobó 70 pruebas en la corrida filtrada. Las tres comprobaciones nativas separadas y la apertura del Explorador pasaron individualmente. La corrida agrupada inicial terminó con `0xc0000005` en la comprobación de ubicación. Esta pasó aislada. [Diagnóstico y corrección posteriores](poc-0.4.6-d.md).
- Pasaron `cargo check --features custom-protocol`, 15 pruebas de Node y la compilación de la interfaz. Los recorridos general y supervisado pasaron en cuatro configuraciones cada uno fuera del sandbox de Chromium. La prueba supervisada usa IPC ficticio.

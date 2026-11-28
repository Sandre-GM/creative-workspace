# PoC 0.4.6-D · Estabilidad de la consulta de ubicación

En Windows 11, la consulta repetida del catálogo WinRT reprodujo el cierre `0xc0000005` registrado en [B](poc-0.4.6-b.md) y [C](poc-0.4.6-c.md). El grupo dirigido incluyó `native_location_probe_preserves_fixture_and_logs_denial`, `native_inventory_uses_host_provider_permissions_and_reads_only_metadata` y `validator_reports_fixture_capabilities_individually`. Cada repetición del grupo arrancó un proceso nuevo y ejecutó las tres pruebas dentro de él.

| Ejecución | Antes | Después |
| --- | --- | --- |
| Una prueba por proceso | 5/5 correctas por cada prueba | 5/5 correctas por cada prueba |
| Grupo con un hilo de pruebas | 8/8 procesos cerrados con `0xc0000005` | 12/12 correctos |
| Grupo con tres hilos de pruebas | 8/8 procesos cerrados con `0xc0000005` | 12/12 correctos |
| Regresión que fuerza tres consultas WinRT consecutivas | Reprodujo `0xc0000005` por sí sola | 15/15 procesos correctos |

**Causa.** Con un hilo de pruebas, ubicación terminó correctamente y el proceso cayó al entrar en la consulta de inventario. GDB y los símbolos PDB del mismo ejecutable situaron la lectura inválida en el acceso al método `GetCurrentSyncRoots` de la tabla de métodos de la interfaz. La pila pasó por `windows_core::imp::factory_cache::FactoryCache::call` y `SyncRoots::provider_catalog`. La proyección de `windows` 0.62.2 conservaba la interfaz de fábrica en una caché estática. Cada consulta cerraba WinRT en su hilo y una consulta posterior reutilizaba la interfaz inválida. Microsoft documenta que el cierre libera recursos del hilo y puede descargar las DLL que cargó. [RoUninitialize](https://learn.microsoft.com/en-us/windows/win32/api/roapi/nf-roapi-rouninitialize)

**Impacto y corrección.** El inventario y la comprobación de ubicación de la aplicación comparten este código cuando falla la lectura del registro. El cierre se observó en el ejecutable de pruebas. La corrección obtiene una interfaz de fábrica para cada consulta, llama al mismo método y libera los objetos WinRT antes de cerrar el hilo. Al llamador solo llegan las rutas o el código de error. `Cargo.toml` declara directamente el tipo de colección que devuelve Windows, ya presente en `Cargo.lock` con la misma versión. [RoGetActivationFactory](https://learn.microsoft.com/en-us/windows/win32/api/roapi/nf-roapi-rogetactivationfactory)

**Validación.** La suite Rust completa pasó tres veces, dos con el paralelismo predeterminado y una con un hilo. Cada ejecución dio 74 aprobadas, 7 ignoradas preexistentes y 0 filtradas. También pasaron las 15 pruebas de npm, la compilación de la interfaz y `cargo check` con `custom-protocol`. La nueva regresión exige que las tres lecturas del catálogo tengan éxito en el host.

Para repetir la comparación desde el repositorio en PowerShell, usando los filtros del ejecutable de pruebas de Rust:

```powershell
cargo test --offline --locked --manifest-path src-tauri/Cargo.toml -- native_location_probe_preserves_fixture native_inventory_uses_host_provider validator_reports_fixture_capabilities --test-threads=1
cargo test --offline --locked --manifest-path src-tauri/Cargo.toml -- native_location_probe_preserves_fixture native_inventory_uses_host_provider validator_reports_fixture_capabilities --test-threads=3
cargo test --offline --locked --manifest-path src-tauri/Cargo.toml native_provider_catalog_survives_repeated_apartment_shutdown
```

Se recomienda cerrar el bloqueo de estabilidad por este defecto en la PoC experimental. La validación corresponde al host Windows 11 ensayado.

# E.4.3.3 · Validación de GitHub Actions en Windows

## Alcance

La rama auxiliar `ci/e4-3-3-windows-temp` contiene el workflow y su script de diagnóstico. GitHub extrae las herramientas desde esa rama y los fuentes en un directorio separado, fijado a `94ae17c0866ef472bf2553ca44bb9a516fb3a6fb`. La comprobación de Git exige ese SHA y un árbol limpio. El job usa un runner Windows alojado por GitHub, un token de lectura y acciones fijadas por SHA. El paquete de validación se construye en la VM, sin el entorno de firma y sin cargar un instalador a GitHub Releases.

El script registra TEMP, TMP y la ruta elegida por un programa Rust. Identifica el nombre final mediante un handle abierto sin seguir puntos de reanálisis y coteja el número de volumen y el índice de archivo. Crea un directorio exclusivo bajo RUNNER_TEMP y verifica sus ancestros, el nombre final y la identidad al reabrirlo. Rust verifica que las dos variables apuntan a la ruta larga validada durante las suites.

Cuando el temporal original usa un alias, se ejecuta además un control de dos casos con las variables originales después de la suite completa. El control exige las dos causas de fallo esperadas y su código de salida. La suite completa tiene su propio control de éxito y recuento. [Diagnóstico E.4.3.2](hito-e-4-3-2-diagnostico-actions.md)

## Incorporación a futuras versiones

En una revisión autorizada del workflow estable, extraer la preparación del temporal a un script común e invocarlo en el paso de pruebas, antes de npm y Cargo. Fijar TEMP y TMP al directorio validado solo en ese proceso, registrar la ruta efectiva y conservar la propagación de fallos de ambos comandos. Dejar el control que reproduce el fallo en la rama de diagnóstico. Mantener el requisito de main y SHA del workflow estable, su token de lectura y la firma fuera de Actions. Medir los recuentos contra las pruebas de cada revisión.

CW-012 recoge el estudio independiente de alias DOS 8.3 y virgulillas literales en rutas operativas. El hito de CI se limita al entorno de ejecución.

## Evidencia

La comprobación local del script detectó un alias 8.3 real y validó un directorio largo exclusivo. La API de GitHub confirmó main y v0.6.0 en el SHA aprobado y los cinco adjuntos del borrador con las mismas huellas que el paquete firmado. [Ejecución de CI](https://github.com/Sandre-GM/creative-workspace/actions/runs/52548916224)

### Resultado remoto del 29 de diciembre de 2026

[Run 52548916224](https://github.com/Sandre-GM/creative-workspace/actions/runs/52548916224) · [Job 162585796761](https://github.com/Sandre-GM/creative-workspace/actions/runs/52548916224/job/162585796761) · Commit auxiliar f0fd4012e3c4e8b15a452c741e75a71543b965b8. GitHub confirmó conclusión satisfactoria en Windows Server 2025.

TEMP y TMP valían ambos `C:\Users\RUNNER~1\AppData\Local\Temp`. Rust eligió esa ruta. El handle devolvió `C:\Users\runneradmin\AppData\Local\Temp` con la misma identidad física. Bajo `D:\a\_temp` se creó y verificó el directorio exclusivo de ruta larga. Rust confirmó el cambio efectivo.

| Comprobación | Resultado |
| --- | --- |
| npm, suite completa | 91 aprobadas, 0 fallidas, 0 omitidas |
| Rust, suite completa | 116 aprobadas, 0 fallidas, 13 ignoradas preexistentes, 0 filtradas |
| Control separado con el alias original | Dos fallos esperados, con los mensajes de ubicación física y virgulilla |
| Compilación estable NSIS | Correcta. El EXE de CI carece de firma. SHA-256 393eac9d52095bac10b3fa0036e1bfbdbdf2aa2745d46a3e384fd1f7e7880b4f |

Los valores efectivos y el control en Windows Server confirman el mecanismo del job anterior. Las protecciones de rutas y las expectativas de las pruebas siguen siendo las de la revisión estable. Los adjuntos de distribución siguen siendo los del paquete firmado aceptado. El borrador queda sin publicar.

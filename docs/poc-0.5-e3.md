# PoC 0.5-E3 · Validación manual en Tauri

## Aislamiento en Windows 11

Usa una máquina virtual desechable o un perfil de Windows de pruebas dedicado, con una copia del proyecto y sin bases ni carpetas de producción. El arranque normal resuelve `app.path().app_local_data_dir()` y crea la base y `Laboratorio` bajo esa ruta. En Windows, Tauri toma la carpeta conocida `LocalApplicationData` y le añade el identificador de la aplicación. El modo `--laboratorio-supervisado` solo expone las operaciones de su muestra de almacenamiento. Para abrir la interfaz completa de E3 usa un identificador único mediante `--config`.

Desde la raíz de la copia de pruebas, en PowerShell, prepara una configuración temporal por cada escenario. Instala antes las dependencias indicadas en [la guía de instalación](instalacion.md).

```powershell
$cwE3Id = 'org.creativeworkspace.e3lab' + [guid]::NewGuid().ToString('N')
$cwE3Config = Join-Path ([IO.Path]::GetTempPath()) "$cwE3Id.json"
@{ identifier = $cwE3Id } | ConvertTo-Json -Compress | Set-Content -LiteralPath $cwE3Config -Encoding ascii
$cwE3Data = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) $cwE3Id
if (Test-Path -LiteralPath $cwE3Data) { throw 'El directorio de este escenario ya existe.' }
$cwE3Data
```

En el escenario de alta limpia, inicia directamente con `npm.cmd run tauri -- dev --config "$cwE3Config"`. En el de migración, genera primero la base v10 descrita abajo y arranca con el mismo comando. Comprueba que `workspace-v11.sqlite3` y `Laboratorio` aparecen solo bajo la ruta de pruebas que acabas de calcular. Usa las raíces ficticias de ese laboratorio y URLs reservadas como `https://example.invalid/material`.

## Recorrido

1. Crea dos clientes ficticios. En el primero, registra un encargo independiente y tres scopes con instrucciones reconocibles. Crea una relación a otro encargo para probar la navegación. Si el encargo tiene carpeta, guarda allí un archivo testigo ficticio y registra una entrega de prueba.
2. En la ficha abre **Gestionar scopes**. Asocia dos scopes. Cambia solo uno por el tercer scope, cancela una desvinculación y luego confirma las necesarias hasta dejar la ficha sin scopes vigentes. Comprueba que cada selector excluye los destinos vigentes y que las confirmaciones identifican la operación y el alcance.
3. Reincorpora el encargo a un scope anterior desde **Añadir encargo** en el historial del scope. Verifica el contador de **Scopes del día** y el filtro de **Encargos** después de cada operación. En la ficha despliega los periodos anteriores y revisa las fechas de inicio y fin.
4. En el historial por jornada comprueba que el encargo sigue una sola vez en su fecha original. En el historial por scope coteja el brief, las posiciones y prioridades, las marcas de cierre y reincorporación y los periodos sin posición documental. Abre la ficha desde ambos historiales y vuelve. Revisa también filtros, búsqueda, página, vista compacta, borrador de scope y retorno desde el encargo de origen.
5. Archiva y retira un encargo con una asociación. En el historial activa **Incluir papelera administrativa** para abrir el retirado. Comprueba **Consultar scopes** en ambos estados y restaura el encargo para recuperar la edición. Cambia de cliente y verifica los destinos y el historial de ese espacio.
6. Cierra y reabre el mismo laboratorio. Coteja IDs, estados, relación, fecha, prioridad y entrega con los valores iniciales. Si creaste un testigo, compara su nombre, ubicación y SHA-256. Después de `npm.cmd run build`, el recorrido `node tests/ui-smoke.cjs --memberships` cubre la respuesta perdida, el reintento con el mismo token, los envíos simultáneos y la selección obsoleta con IPC ficticio.

## Base ficticia v10 y comprobación de la migración

Prepara otro identificador con el bloque de aislamiento. Antes de abrir Tauri, ejecuta desde la raíz del proyecto en esa misma sesión. La muestra incluye una fecha documental inferida, una incorporación con fecha registrada, una revisión, una entrega verificada y un cliente separado.

```powershell
$cwE3Legacy = Join-Path $cwE3Data 'workspace-v10.sqlite3'
@'
from pathlib import Path
import sqlite3
import sys

path = Path(sys.argv[1])
path.parent.mkdir(exist_ok=False)
sql = Path('src-tauri/sql')
with sqlite3.connect(path) as db:
    db.execute('PRAGMA foreign_keys=ON')
    for name in ['schema.sql', *(f'v{i}.sql' for i in range(2, 11))]:
        db.executescript((sql / name).read_text(encoding='utf-8'))
    db.executescript("""
        INSERT INTO clients VALUES(1,'Taller ficticio','Taller'),(2,'Otro ficticio','Otro');
        INSERT INTO jobs(id,client_id,day,name,status) VALUES
          (1,1,'11-20-26','Portada ficticia','none'),(2,2,'11-19-26','Otro encargo','none');
        INSERT INTO scopes VALUES
          (1,1,'a','P4: Brief original','2026-11-20T10:00:00Z'),
          (2,1,'b','Incorporación posterior','2026-11-20T11:00:00Z'),
          (3,2,'c','Brief de otro cliente','2026-11-19T10:00:00Z');
        INSERT INTO scope_items VALUES
          (1,1,0,1,'new','Título original',4),(1,1,1,1,'revision','Revisión',2),
          (1,2,0,1,'new','Alta posterior',1),(2,3,0,2,'new','Otro encargo',NULL);
        INSERT INTO scope_origins VALUES(2,0,1,'2026-11-25T09:00:00Z');
        INSERT INTO deliveries VALUES(1,1,1,1,'2026-11-23','Otro','https://example.invalid/material','','Entrega ficticia');
        INSERT INTO verifications VALUES(1,'2026-11-24','Confirmación ficticia');
    """)
    assert db.execute('PRAGMA user_version').fetchone() == (10,)
    assert db.execute('PRAGMA foreign_key_check').fetchall() == []
for client in ('Taller', 'Otro'):
    (path.parent / 'Laboratorio' / client).mkdir(parents=True)
'@ | python - "$cwE3Legacy"
if ($LASTEXITCODE -ne 0) { throw 'Falló la generación de la muestra v10.' }
$cwE3LegacyHash = (Get-FileHash -LiteralPath $cwE3Legacy).Hash
npm.cmd run tauri -- dev --config "$cwE3Config"
```

En el arranque elige **Continuar con mis espacios**. En el scope #1, comprueba que las dos posiciones comparten un periodo con fecha inferida y que la revisión conserva su entrega verificada. En el scope #2 comprueba que el periodo empieza el 25 de noviembre de 2026 y que la consulta lo muestra como fecha registrada. Desvincula la portada del scope #1, vuelve a asociarla y confirma que ambos periodos se ven bajo el mismo encargo, con las posiciones originales en el periodo cerrado.

Tras cerrar la aplicación verifica que la v10 conserva su hash y que la v11 supera los controles SQLite.

```powershell
if ((Get-FileHash -LiteralPath $cwE3Legacy).Hash -ne $cwE3LegacyHash) { throw 'El origen v10 cambió.' }
@'
from pathlib import Path
import sqlite3
import sys

with sqlite3.connect(Path(sys.argv[1]).as_uri() + '?mode=ro', uri=True) as db:
    assert db.execute('PRAGMA user_version').fetchone() == (11,)
    assert db.execute('PRAGMA integrity_check').fetchone() == ('ok',)
    assert db.execute('PRAGMA foreign_key_check').fetchall() == []
    assert db.execute('SELECT count(*) FROM scope_item_memberships').fetchone() == (4,)
'@ | python - (Join-Path $cwE3Data 'workspace-v11.sqlite3')
```

El alcance y la recuperación de la base anterior se describen en [el contrato de E2](poc-0.5-e2.md).

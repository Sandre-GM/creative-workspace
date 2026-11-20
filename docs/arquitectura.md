# Decisiones de arquitectura

## Fuente administrativa
Un archivo workspace.sqlite3 reside en el directorio local de datos de la aplicación, junto a Laboratorio. Cada espacio tiene una raíz única. Las tablas clients y jobs conservan metadatos independientes del contenido del disco. La fecha es la fecha civil local de Windows al registrar y queda fijada durante los reintentos. El esquema v1 usa claves foráneas por conexión, unicidad y un índice para listar encargos por cliente.

## Registro y fallos
1. Rust valida el nombre e inserta el encargo pendiente mediante autocommit. La clave cliente, día y nombre reutiliza el registro ante repeticiones.
2. Si la raíz existe, abre la raíz con un handle y crea la fecha y el encargo de un nivel por vez. Ante AlreadyExists comprueba que el objeto sea un directorio permitido.
3. Actualiza el estado. Si falla el disco, la fila muestra error y admite reintento. Si el proceso se interrumpe después de la inserción, el estado pendiente también admite reintento. Si se pierde acceso a SQLite durante la actualización, el estado previo puede permanecer.
4. Abrir o medir consulta la ruta desde la fila. Ninguna de esas operaciones crea carpetas. “Carpeta preparada” indica el resultado de la última preparación. Windows puede haber eliminado la carpeta después.

## Seguridad del laboratorio
La raíz elegible es un hijo directo del laboratorio privado por usuario. El selector nativo puede navegar, pero Rust rechaza selecciones externas o anidadas. Al asignar una raíz se exige que esté vacía. El nombre visible del cliente admite Unicode. Los componentes de ruta se limitan a ASCII y 72 caracteres para evitar alias 8.3, dispositivos DOS, espacios finales, rutas absolutas, ADS y ambigüedad de comparación con NOCASE en SQLite. Un nombre de encargo repetido el mismo día identifica el mismo trabajo.

Los directorios se abren con OPEN_REPARSE_POINT y BACKUP_SEMANTICS. Se retienen handles al recorrer cada nivel y se excluye compartir escritura y borrado mientras se usa la ruta. Se asume un directorio de datos local y una cuenta de Windows de confianza. Esta PoC no protege contra manipulación maliciosa de la base o de los ancestros del perfil por software con acceso a esa cuenta. Explorer recibe un argumento de ruta y conserva el control tras el lanzamiento.

## Rendimiento
El escaneo se ejecuta en spawn_blocking. Un mutex con try_lock limita a uno los escaneos activos por proceso. El recorrido procesa entradas sin acumular una lista completa. Cuenta bytes lógicos por entrada y omite reparse points, objetos inaccesibles y niveles posteriores a 64. El resultado muestra omisiones. No promete un snapshot si cambia el contenido durante el escaneo. No calcula espacio físico ni descuenta hardlinks. Una raíz inaccesible produce error explícito.

## Límites y evolución
La PoC usa comandos pequeños en main.rs, un módulo SQLite en store.rs y otro de operaciones Windows en fsops.rs. React no recibe acceso general al sistema de archivos. Los archivos SQL son compartidos con pruebas independientes. SQLite y NTFS no comparten una transacción; el orden de escritura y la preparación idempotente cubren interrupciones. No hay migración desde productos previos. El identificador de aplicación usa un espacio de datos propio de la PoC.

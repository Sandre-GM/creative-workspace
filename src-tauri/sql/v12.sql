CREATE UNIQUE INDEX storage_client_folder ON storage_paths(client_id,id);

CREATE TABLE assistance_attempts (
 request_id TEXT PRIMARY KEY NOT NULL,
 client_id INTEGER NOT NULL, job_id INTEGER NOT NULL, revision_id INTEGER,
 folder_id INTEGER NOT NULL, root_path TEXT NOT NULL, relative TEXT NOT NULL,
 path_key TEXT NOT NULL, checked TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64),
 -- Volume/file IDs in order from the authorized client root through the parent.
 ancestors TEXT NOT NULL CHECK(json_type(ancestors)='array' AND json_array_length(ancestors)>0),
 root_identity TEXT GENERATED ALWAYS AS (json_extract(ancestors,'$[0]')) VIRTUAL,
 parent_identity TEXT GENERATED ALWAYS AS (json_extract(ancestors,'$[#-1]')) VIRTUAL,
 folder_identity TEXT NOT NULL, admin_evidence TEXT NOT NULL CHECK(length(admin_evidence)=64),
 security TEXT NOT NULL CHECK(json_valid(security) AND json_extract(security,'$.adapter') IS 'simulated'),
 confirmed_at TEXT NOT NULL,
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,job_id,revision_id) REFERENCES revisions(client_id,job_id,id),
 FOREIGN KEY(client_id,folder_id) REFERENCES storage_paths(client_id,id)
);

CREATE TABLE assistance_events (
 id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES assistance_attempts(request_id),
 recorded_at TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN
 ('reserved','started','open_error','blocked','intact','absent','modified','uncertain','restored','resolved')),
 detail TEXT NOT NULL,
 observed_ancestors TEXT, observed_object TEXT, observed_digest TEXT,
 CHECK((kind IN ('absent','intact','modified','restored'))=(observed_ancestors IS NOT NULL)),
 CHECK((kind IN ('intact','modified','restored'))=(observed_object IS NOT NULL)),
 CHECK((observed_object IS NULL)=(observed_digest IS NULL))
);
CREATE INDEX assistance_event_order ON assistance_events(request_id,id);
CREATE UNIQUE INDEX assistance_reservation ON assistance_events(request_id) WHERE kind='reserved';
CREATE UNIQUE INDEX assistance_return ON assistance_events(request_id) WHERE kind IN ('started','open_error','blocked');
CREATE UNIQUE INDEX assistance_resolution ON assistance_events(request_id) WHERE kind='resolved';

CREATE TRIGGER assistance_context BEFORE INSERT ON assistance_attempts
WHEN NOT EXISTS (
 SELECT 1 FROM job_cycles j JOIN storage_paths p ON p.client_id=j.client_id
 LEFT JOIN revisions r ON (r.client_id,r.job_id,r.id)=(j.client_id,j.id,j.current_revision)
 WHERE j.client_id=NEW.client_id AND j.id=NEW.job_id AND j.current_revision IS NEW.revision_id
 AND p.id=NEW.folder_id AND p.checked=NEW.checked AND p.digest=NEW.digest AND p.relative=NEW.relative
 AND p.relative=coalesce(replace(r.relative_folder,'/','\'),j.day||'\'||j.folder) COLLATE NOCASE)
BEGIN SELECT RAISE(ABORT,'La observación no pertenece a la carpeta y ciclo vigentes.'); END;

CREATE TRIGGER assistance_exclusive BEFORE INSERT ON assistance_attempts
WHEN EXISTS (
 SELECT 1 FROM assistance_attempts a
 WHERE a.request_id=NEW.request_id OR
 (NOT EXISTS(SELECT 1 FROM assistance_events e WHERE e.request_id=a.request_id AND e.kind='resolved')
 AND (a.folder_identity=NEW.folder_identity OR a.path_key=NEW.path_key
 OR substr(a.path_key,1,length(NEW.path_key)+1)=NEW.path_key||'\'
 OR substr(NEW.path_key,1,length(a.path_key)+1)=a.path_key||'\'
 OR a.folder_identity IN (SELECT value FROM json_each(NEW.ancestors))
 OR NEW.folder_identity IN (SELECT value FROM json_each(a.ancestors)))))
BEGIN SELECT RAISE(ABORT,'Solicitud repetida o asistencia pendiente sobre una ruta incompatible.'); END;

CREATE TRIGGER assistance_attempt_fixed BEFORE UPDATE ON assistance_attempts
BEGIN SELECT RAISE(ABORT,'Autorización inmutable.'); END;
CREATE TRIGGER assistance_attempt_keep BEFORE DELETE ON assistance_attempts
BEGIN SELECT RAISE(ABORT,'Autorización histórica.'); END;
CREATE TRIGGER assistance_event_fixed BEFORE UPDATE ON assistance_events
BEGIN SELECT RAISE(ABORT,'Evento inmutable.'); END;
CREATE TRIGGER assistance_event_keep BEFORE DELETE ON assistance_events
BEGIN SELECT RAISE(ABORT,'Evento histórico.'); END;
-- SQLite REPLACE can bypass a DELETE trigger when recursive triggers are off.
CREATE TRIGGER assistance_event_insert BEFORE INSERT ON assistance_events
WHEN EXISTS(SELECT 1 FROM assistance_events WHERE id=NEW.id OR
 (request_id=NEW.request_id AND
  (kind='resolved' OR (kind=NEW.kind AND kind='reserved') OR
   (kind IN ('blocked','started','open_error') AND NEW.kind IN ('blocked','started','open_error')))))
 OR (NEW.kind='restored' AND NOT EXISTS(SELECT 1 FROM assistance_events
     WHERE request_id=NEW.request_id AND kind='absent'))
BEGIN SELECT RAISE(ABORT,'Secuencia incompatible con el historial.'); END;

PRAGMA user_version=12;

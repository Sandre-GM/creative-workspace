CREATE UNIQUE INDEX deliveries_context ON deliveries(client_id,job_id,id);

CREATE TABLE cleanup_authorizations (
 id INTEGER PRIMARY KEY,
 client_id INTEGER NOT NULL, folder_id INTEGER NOT NULL, job_id INTEGER NOT NULL,
 revision_id INTEGER, delivery_id INTEGER NOT NULL REFERENCES verifications(delivery_id),
 digest TEXT NOT NULL CHECK(length(digest)=64), verified_at INTEGER NOT NULL,
 authorized_at TEXT NOT NULL, invalidated_at TEXT,
 FOREIGN KEY(client_id,folder_id) REFERENCES storage_paths(client_id,id),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,job_id,revision_id) REFERENCES revisions(client_id,job_id,id),
 FOREIGN KEY(client_id,job_id,delivery_id) REFERENCES deliveries(client_id,job_id,id)
);
CREATE UNIQUE INDEX active_cleanup_authorization ON cleanup_authorizations(client_id,folder_id)
 WHERE invalidated_at IS NULL;

CREATE TABLE manual_cleanups (
 id INTEGER PRIMARY KEY,
 client_id INTEGER NOT NULL, folder_id INTEGER NOT NULL, job_id INTEGER NOT NULL,
 revision_id INTEGER, confirmed_at TEXT NOT NULL, reappeared_at TEXT,
 FOREIGN KEY(client_id,folder_id) REFERENCES storage_paths(client_id,id),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,job_id,revision_id) REFERENCES revisions(client_id,job_id,id)
);
CREATE UNIQUE INDEX active_manual_cleanup ON manual_cleanups(client_id,folder_id)
 WHERE reappeared_at IS NULL;

CREATE TRIGGER invalidate_cleanup_authorization AFTER UPDATE OF digest ON storage_paths
WHEN NEW.digest IS NOT OLD.digest
BEGIN
 UPDATE cleanup_authorizations SET invalidated_at=NEW.checked
 WHERE client_id=NEW.client_id AND folder_id=NEW.id AND invalidated_at IS NULL;
END;

CREATE TRIGGER observe_cleanup_reappearance AFTER UPDATE OF state ON storage_paths
WHEN NEW.state IN ('Disponible','Parcial','Requiere revisión')
BEGIN
 UPDATE manual_cleanups SET reappeared_at=NEW.checked
 WHERE client_id=NEW.client_id AND folder_id=NEW.id AND reappeared_at IS NULL;
END;

CREATE VIEW storage_availability AS
 SELECT p.client_id,p.id,p.relative,p.checked,m.confirmed_at,
 CASE
   WHEN p.state='Ruta no encontrada' AND m.confirmed_at IS NOT NULL THEN 'cleaned'
   WHEN p.state='Ruta no encontrada' THEN 'missing'
   WHEN p.state='Inaccesible' THEN 'unknown'
   WHEN p.state IN ('Disponible','Parcial','Requiere revisión') THEN 'available'
   ELSE 'unchecked'
 END AS availability
 FROM storage_paths p LEFT JOIN manual_cleanups m
 ON m.client_id=p.client_id AND m.folder_id=p.id AND m.reappeared_at IS NULL;

PRAGMA user_version=13;

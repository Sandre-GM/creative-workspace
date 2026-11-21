ALTER TABLE jobs ADD COLUMN lifecycle TEXT NOT NULL DEFAULT 'current' CHECK(lifecycle IN ('current','archived','removed'));
ALTER TABLE jobs ADD COLUMN priority INTEGER CHECK(priority BETWEEN 1 AND 99);
ALTER TABLE jobs ADD COLUMN admin_notes TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN folder_title TEXT;
UPDATE jobs SET folder_title=name;
CREATE TRIGGER remember_folder_title AFTER INSERT ON jobs WHEN NEW.folder_title IS NULL
BEGIN UPDATE jobs SET folder_title=NEW.name WHERE id=NEW.id; END;
CREATE INDEX scope_job_lookup ON scope_items(client_id,job_id,scope_id);
UPDATE jobs SET priority=(SELECT i.priority FROM scope_items i WHERE i.client_id=jobs.client_id AND i.job_id=jobs.id AND i.kind='new' ORDER BY i.scope_id,i.position LIMIT 1);
CREATE TABLE scope_origins (
 scope_id INTEGER NOT NULL, position INTEGER NOT NULL, linked INTEGER NOT NULL CHECK(linked IN (0,1)), added_at TEXT,
 PRIMARY KEY(scope_id,position), FOREIGN KEY(scope_id,position) REFERENCES scope_items(scope_id,position)
);
CREATE VIEW scope_history AS SELECT i.client_id,i.scope_id,i.position,i.job_id,
 CASE WHEN o.linked=1 THEN 'linked' ELSE i.kind END AS kind,i.title,i.priority,o.added_at
 FROM scope_items i LEFT JOIN scope_origins o USING(scope_id,position);
CREATE TABLE scope_additions(client_id INTEGER NOT NULL,scope_id INTEGER NOT NULL,token TEXT NOT NULL,job_id INTEGER NOT NULL,original_title TEXT NOT NULL,folder INTEGER NOT NULL,
 PRIMARY KEY(client_id,scope_id,token),FOREIGN KEY(client_id,scope_id) REFERENCES scopes(client_id,id),FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id));
PRAGMA user_version=5;

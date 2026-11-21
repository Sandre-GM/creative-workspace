ALTER TABLE jobs ADD COLUMN finished INTEGER NOT NULL DEFAULT 0 CHECK(finished IN (0,1));
ALTER TABLE jobs ADD COLUMN keep_local INTEGER NOT NULL DEFAULT 0 CHECK(keep_local IN (0,1));
ALTER TABLE jobs ADD COLUMN protected INTEGER NOT NULL DEFAULT 0 CHECK(protected IN (0,1));
ALTER TABLE jobs ADD COLUMN review_cleanup INTEGER NOT NULL DEFAULT 0 CHECK(review_cleanup IN (0,1));

CREATE UNIQUE INDEX scope_item_identity ON scope_items(client_id,job_id,scope_id,position);
CREATE TABLE revisions (
 id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, job_id INTEGER NOT NULL,
 title TEXT NOT NULL, created TEXT NOT NULL, relative_folder TEXT,
 scope_id INTEGER, position INTEGER, CHECK ((scope_id IS NULL) = (position IS NULL)),
 UNIQUE(scope_id,position), UNIQUE(client_id,job_id,id),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,job_id,scope_id,position) REFERENCES scope_items(client_id,job_id,scope_id,position)
);
INSERT INTO revisions(client_id,job_id,title,created,scope_id,position)
 SELECT i.client_id,i.job_id,i.title,s.created,i.scope_id,i.position
 FROM scope_items i JOIN scopes s ON s.id=i.scope_id WHERE i.kind='revision'
 ORDER BY i.scope_id,i.position;
CREATE TRIGGER revision_from_scope AFTER INSERT ON scope_items WHEN NEW.kind='revision'
BEGIN
 INSERT INTO revisions(client_id,job_id,title,created,scope_id,position)
 SELECT NEW.client_id,NEW.job_id,NEW.title,created,NEW.scope_id,NEW.position FROM scopes WHERE id=NEW.scope_id;
END;
CREATE TABLE deliveries (
 id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, job_id INTEGER NOT NULL, revision_id INTEGER,
 delivered_on TEXT NOT NULL, medium TEXT NOT NULL CHECK(medium IN ('Dropbox','Google Drive','Correo','Entrega directa','Otro')),
 url TEXT, notes TEXT NOT NULL, token TEXT NOT NULL, UNIQUE(client_id,job_id,token),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,job_id,revision_id) REFERENCES revisions(client_id,job_id,id)
);
CREATE INDEX deliveries_job ON deliveries(client_id,job_id,id);
CREATE TABLE verifications (
 delivery_id INTEGER PRIMARY KEY REFERENCES deliveries(id),
 verified_at TEXT NOT NULL, detail TEXT NOT NULL
);
PRAGMA user_version=3;

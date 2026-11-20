ALTER TABLE jobs RENAME TO jobs_v1;
CREATE TABLE jobs (
 id INTEGER PRIMARY KEY,
 client_id INTEGER NOT NULL REFERENCES clients(id),
 day TEXT NOT NULL, name TEXT NOT NULL, folder TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','ready','error','none')),
 detail TEXT NOT NULL DEFAULT '',
 UNIQUE(client_id,id),
 UNIQUE(client_id,day,folder COLLATE NOCASE)
);
INSERT INTO jobs(id,client_id,day,name,folder,status,detail)
 SELECT id,client_id,day,name,CASE WHEN status='ready' THEN name END,status,detail FROM jobs_v1;
DROP TABLE jobs_v1;
CREATE INDEX jobs_by_client ON jobs(client_id,id DESC);
CREATE TABLE scopes (
 id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
 token TEXT NOT NULL, original TEXT NOT NULL, created TEXT NOT NULL,
 UNIQUE(client_id,token), UNIQUE(client_id,id)
);
CREATE TABLE scope_items (
 client_id INTEGER NOT NULL, scope_id INTEGER NOT NULL, position INTEGER NOT NULL,
 job_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('new','revision')),
 title TEXT NOT NULL, priority INTEGER CHECK(priority BETWEEN 1 AND 99),
 PRIMARY KEY(scope_id,position),
 FOREIGN KEY(client_id,scope_id) REFERENCES scopes(client_id,id),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id)
);
CREATE INDEX scopes_by_client ON scopes(client_id,id DESC);
PRAGMA user_version=2;

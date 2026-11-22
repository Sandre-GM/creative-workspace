ALTER TABLE storage_paths ADD COLUMN digest TEXT;
CREATE TABLE storage_totals (
 client_id INTEGER PRIMARY KEY REFERENCES clients(id), bytes INTEGER, checked TEXT NOT NULL, warning TEXT NOT NULL
);
CREATE TABLE cleanup_history (
 id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
 folder_id INTEGER NOT NULL REFERENCES storage_paths(id), path TEXT NOT NULL,
 job_id INTEGER, started TEXT NOT NULL, result TEXT NOT NULL, detail TEXT NOT NULL,
 bytes INTEGER, FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id)
);
PRAGMA user_version=8;

PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  root TEXT NOT NULL COLLATE NOCASE UNIQUE
);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  day TEXT NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE,
  status TEXT NOT NULL CHECK(status IN ('pending','ready','error')),
  detail TEXT NOT NULL DEFAULT '',
  UNIQUE(client_id, day, name)
);
CREATE INDEX IF NOT EXISTS jobs_by_client ON jobs(client_id, id DESC);
PRAGMA user_version = 1;
COMMIT;

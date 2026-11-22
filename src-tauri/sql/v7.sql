CREATE TABLE storage_paths (
 id INTEGER PRIMARY KEY,
 client_id INTEGER NOT NULL REFERENCES clients(id),
 relative TEXT NOT NULL COLLATE NOCASE,
 checked TEXT NOT NULL, state TEXT NOT NULL, risk TEXT NOT NULL,
 bytes INTEGER, files INTEGER, measured TEXT, newest INTEGER,
 skipped INTEGER NOT NULL DEFAULT 0,
 permanent INTEGER NOT NULL DEFAULT 0 CHECK(permanent IN (0,1)),
 -- Reserved for a future explicitly recorded operation. Absence never sets this field.
 retired_at TEXT,
 UNIQUE(client_id,relative)
);
PRAGMA user_version=7;

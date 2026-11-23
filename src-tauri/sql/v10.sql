-- Every reference points from a newly created job to an older one.
CREATE TABLE job_relations (
 client_id INTEGER NOT NULL,
 job_id INTEGER PRIMARY KEY,
 source_id INTEGER NOT NULL CHECK (source_id < job_id),
 kind TEXT NOT NULL CHECK (kind IN ('adjustment','based_on')),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,source_id) REFERENCES jobs(client_id,id)
);
CREATE INDEX related_source ON job_relations(client_id,source_id);
CREATE TABLE independent_requests (
 client_id INTEGER NOT NULL, token TEXT NOT NULL, job_id INTEGER NOT NULL,
 original_title TEXT NOT NULL, PRIMARY KEY(client_id,token),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id)
);
PRAGMA user_version=10;

CREATE TABLE scope_memberships (
 id INTEGER PRIMARY KEY,
 client_id INTEGER NOT NULL, job_id INTEGER NOT NULL, scope_id INTEGER NOT NULL,
 started_at TEXT NOT NULL, ended_at TEXT,
 provenance TEXT NOT NULL CHECK(provenance IN ('migration','item','administrative')),
 inferred INTEGER NOT NULL CHECK(inferred IN (0,1)),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,scope_id) REFERENCES scopes(client_id,id),
 UNIQUE(client_id,job_id,id), UNIQUE(client_id,job_id,scope_id,id)
);
CREATE UNIQUE INDEX active_scope_membership ON scope_memberships(client_id,job_id,scope_id) WHERE ended_at IS NULL;
CREATE INDEX memberships_by_scope ON scope_memberships(client_id,scope_id,ended_at,job_id);

CREATE TABLE scope_item_memberships (
 client_id INTEGER NOT NULL, job_id INTEGER NOT NULL, scope_id INTEGER NOT NULL,
 position INTEGER NOT NULL, membership_id INTEGER NOT NULL,
 PRIMARY KEY(scope_id,position),
 FOREIGN KEY(client_id,job_id,scope_id,position) REFERENCES scope_items(client_id,job_id,scope_id,position),
 FOREIGN KEY(client_id,job_id,scope_id,membership_id) REFERENCES scope_memberships(client_id,job_id,scope_id,id)
);
CREATE TABLE scope_membership_requests (
 client_id INTEGER NOT NULL, job_id INTEGER NOT NULL, token TEXT NOT NULL,
 operation TEXT NOT NULL, expected INTEGER, destination INTEGER, opened INTEGER,
 PRIMARY KEY(client_id,token),
 CHECK((operation='associate' AND expected IS NULL AND destination IS NOT NULL AND opened IS NOT NULL)
    OR (operation='unlink' AND expected IS NOT NULL AND destination IS NULL AND opened IS NULL)
    OR (operation='change' AND expected IS NOT NULL AND destination IS NOT NULL AND opened IS NOT NULL)),
 FOREIGN KEY(client_id,job_id) REFERENCES jobs(client_id,id),
 FOREIGN KEY(client_id,job_id,expected) REFERENCES scope_memberships(client_id,job_id,id),
 FOREIGN KEY(client_id,job_id,destination,opened) REFERENCES scope_memberships(client_id,job_id,scope_id,id)
);

WITH dated AS (
 SELECT i.*,coalesce(i.added_at,s.created) AS start,
 row_number() OVER (PARTITION BY i.client_id,i.job_id,i.scope_id
 ORDER BY julianday(coalesce(i.added_at,s.created)),i.position) AS ordinal
 FROM scope_history i JOIN scopes s ON s.client_id=i.client_id AND s.id=i.scope_id
)
INSERT INTO scope_memberships(client_id,job_id,scope_id,started_at,provenance,inferred)
 SELECT client_id,job_id,scope_id,start,'migration',added_at IS NULL FROM dated WHERE ordinal=1;
INSERT INTO scope_item_memberships
 SELECT i.client_id,i.job_id,i.scope_id,i.position,m.id FROM scope_items i
 JOIN scope_memberships m USING(client_id,job_id,scope_id);

-- Covers every documentary writer, including direct inserts by the isolated lab.
CREATE TRIGGER membership_requires_current BEFORE INSERT ON scope_memberships
 WHEN NOT EXISTS(SELECT 1 FROM jobs WHERE client_id=NEW.client_id AND id=NEW.job_id AND lifecycle='current')
 BEGIN SELECT RAISE(ABORT,'Encargo no vigente'); END;
CREATE TRIGGER membership_close_only BEFORE UPDATE ON scope_memberships
 WHEN OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL
 OR (NEW.id,NEW.client_id,NEW.job_id,NEW.scope_id,NEW.started_at,NEW.provenance,NEW.inferred)
 IS NOT (OLD.id,OLD.client_id,OLD.job_id,OLD.scope_id,OLD.started_at,OLD.provenance,OLD.inferred)
 OR NOT EXISTS(SELECT 1 FROM jobs WHERE client_id=OLD.client_id AND id=OLD.job_id AND lifecycle='current')
 BEGIN SELECT RAISE(ABORT,'Cierre de periodo inválido'); END;
CREATE TRIGGER membership_preserve BEFORE DELETE ON scope_memberships
 BEGIN SELECT RAISE(ABORT,'El periodo forma parte del historial'); END;
CREATE TRIGGER membership_from_item AFTER INSERT ON scope_items BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM jobs WHERE client_id=NEW.client_id AND id=NEW.job_id AND lifecycle='current')
 THEN RAISE(ABORT,'Encargo no vigente') END;
 INSERT INTO scope_memberships(client_id,job_id,scope_id,started_at,provenance,inferred)
 SELECT NEW.client_id,NEW.job_id,NEW.scope_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'item',0
 WHERE NOT EXISTS (SELECT 1 FROM scope_memberships WHERE client_id=NEW.client_id
 AND job_id=NEW.job_id AND scope_id=NEW.scope_id AND ended_at IS NULL);
 INSERT INTO scope_item_memberships
 SELECT NEW.client_id,NEW.job_id,NEW.scope_id,NEW.position,id FROM scope_memberships
 WHERE client_id=NEW.client_id AND job_id=NEW.job_id AND scope_id=NEW.scope_id AND ended_at IS NULL;
END;
PRAGMA user_version=11;

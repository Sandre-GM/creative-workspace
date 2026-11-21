ALTER TABLE jobs ADD COLUMN close_rule TEXT NOT NULL DEFAULT 'verified' CHECK(close_rule IN ('verified','delivered','production'));
CREATE INDEX revision_cycle ON revisions(client_id,job_id,id DESC);
CREATE INDEX cycle_deliveries ON deliveries(client_id,job_id,revision_id,delivered_on DESC,id DESC);
CREATE VIEW job_cycles AS SELECT j.*,
 (SELECT max(r.id) FROM revisions r WHERE r.client_id=j.client_id AND r.job_id=j.id) AS current_revision
 FROM jobs j;
CREATE TRIGGER reopen_after_revision AFTER INSERT ON revisions
BEGIN
 UPDATE jobs SET production='pending',finished=0,
 priority=coalesce((SELECT priority FROM scope_items WHERE scope_id=NEW.scope_id AND position=NEW.position),priority)
 WHERE id=NEW.job_id AND client_id=NEW.client_id;
END;
PRAGMA user_version=6;

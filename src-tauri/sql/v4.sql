ALTER TABLE jobs ADD COLUMN production TEXT NOT NULL DEFAULT 'pending' CHECK(production IN ('pending','active','review','waiting','finished'));
ALTER TABLE jobs ADD COLUMN retention TEXT NOT NULL DEFAULT 'unspecified' CHECK(retention IN ('unspecified','keep','protect','review','conflict'));
ALTER TABLE jobs ADD COLUMN availability TEXT NOT NULL DEFAULT 'unchecked' CHECK(availability IN ('unchecked','available','missing','unknown','unlinked'));
ALTER TABLE jobs ADD COLUMN checked_at TEXT;
UPDATE jobs SET production=CASE WHEN finished=1 THEN 'finished' ELSE 'pending' END,
 retention=CASE WHEN keep_local+protected+review_cleanup>1 THEN 'conflict' WHEN protected=1 THEN 'protect' WHEN keep_local=1 THEN 'keep' WHEN review_cleanup=1 THEN 'review' ELSE 'unspecified' END;
PRAGMA user_version=4;

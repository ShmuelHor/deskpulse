-- Up Migration
-- SPEC §5 focus: what a session held is kept as long as the session, with why it ended.
-- Additive only, so the previous version keeps working: it still uses `queued_alerts`.

ALTER TABLE focus_sessions
  -- NULL for a session that ran out before this migration, or that an older version closed.
  ADD COLUMN end_reason text CHECK (end_reason IN ('completed', 'stopped', 'replaced')),
  -- Every alert the session held, those no longer listed included. NULL means they were not
  -- recorded per session, which is what an older version's insert leaves.
  ADD COLUMN held_total integer CHECK (held_total BETWEEN 0 AND 1000000);

CREATE TABLE held_alerts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES focus_sessions (id) ON DELETE CASCADE,
  alert_key text NOT NULL CHECK (alert_key ~ '^[a-zA-Z0-9:._-]{1,128}$'),
  type text NOT NULL CHECK (type IN (
    'battery-low', 'battery-critical', 'battery-plugged-full', 'pressure-incident',
    'memory-critical', 'thermal', 'memory-leak'
  )),
  ts timestamptz NOT NULL,
  params jsonb NOT NULL CHECK (jsonb_typeof(params) = 'object'),
  queued_at timestamptz NOT NULL
);

CREATE INDEX held_alerts_by_session ON held_alerts (session_id, id);

-- The open session's queue is still complete, so it carries over. Copied, not moved: an older
-- version started again would still find it.
INSERT INTO held_alerts (session_id, alert_key, type, ts, params, queued_at)
SELECT s.id, q.alert_key, q.type, q.ts, q.params, q.queued_at
FROM queued_alerts q CROSS JOIN focus_sessions s
WHERE s.ended_at IS NULL
ORDER BY q.id;

UPDATE focus_sessions s
SET held_total = (SELECT count(*) FROM held_alerts h WHERE h.session_id = s.id)
WHERE s.ended_at IS NULL;

-- Down Migration
DROP TABLE held_alerts;
ALTER TABLE focus_sessions DROP COLUMN held_total, DROP COLUMN end_reason;

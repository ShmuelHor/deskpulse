-- Up Migration
-- T47: when tracking was paused and resumed, so that a sample from a pause is dropped however late
-- it arrives. A trigger on `settings` writes it, in the transaction of the change itself and for
-- every writer, the previous gateway version included. The public Settings contract is unchanged.
CREATE TABLE tracking_pauses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  paused_at timestamptz NOT NULL,
  -- NULL while the pause is still on.
  resumed_at timestamptz CHECK (resumed_at >= paused_at)
);

-- At most one pause is open.
CREATE UNIQUE INDEX tracking_pauses_open ON tracking_pauses ((true)) WHERE resumed_at IS NULL;

CREATE FUNCTION record_tracking_pause() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  -- Both bounds are far beyond what an agent can still be holding in its 50 MiB buffer.
  keep_for CONSTANT interval := '400 days';
  keep_at_most CONSTANT integer := 1000;
  changed_at CONSTANT timestamptz := clock_timestamp();
  setting text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- A missing row means the defaults, so not paused.
    setting := 'false';
  ELSE
    setting := NEW.value ->> 'trackingPaused';
  END IF;

  IF setting = 'true' THEN
    -- Saving a pause that is already on keeps its start.
    INSERT INTO tracking_pauses (paused_at) VALUES (changed_at)
      ON CONFLICT ((true)) WHERE resumed_at IS NULL DO NOTHING;
  ELSIF setting = 'false' THEN
    -- LEAST and GREATEST: a clock moved back during the pause widens it instead of emptying it.
    UPDATE tracking_pauses
      SET paused_at = LEAST(paused_at, changed_at), resumed_at = GREATEST(paused_at, changed_at)
      WHERE resumed_at IS NULL;
  END IF;

  DELETE FROM tracking_pauses WHERE resumed_at < changed_at - keep_for;
  -- Beyond the count, the two oldest become one. It covers more, never less.
  WHILE (SELECT count(*) FROM tracking_pauses) > keep_at_most LOOP
    WITH oldest AS (
      SELECT id, paused_at, resumed_at FROM tracking_pauses ORDER BY id LIMIT 2
    ), dropped AS (
      DELETE FROM tracking_pauses WHERE id = (SELECT min(id) FROM oldest)
    )
    UPDATE tracking_pauses
      SET paused_at = (SELECT min(paused_at) FROM oldest),
          resumed_at = CASE WHEN tracking_pauses.resumed_at IS NULL THEN NULL
                            ELSE (SELECT max(resumed_at) FROM oldest) END
      WHERE id = (SELECT max(id) FROM oldest);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER settings_tracking_pause AFTER INSERT OR UPDATE OR DELETE ON settings
  FOR EACH ROW EXECUTE FUNCTION record_tracking_pause();

-- A pause already saved when this is applied starts now.
INSERT INTO tracking_pauses (paused_at)
  SELECT clock_timestamp() FROM settings WHERE value ->> 'trackingPaused' = 'true';

-- Down Migration
DROP TRIGGER settings_tracking_pause ON settings;
DROP FUNCTION record_tracking_pause();
DROP TABLE tracking_pauses;

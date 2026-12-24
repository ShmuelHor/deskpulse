-- Up Migration
-- T85: a threshold the user had changed becomes the nearest sensitivity level (SPEC §5 system); a
-- value halfway between two levels is `normal`. Rows that map to `normal` everywhere and rows with
-- chosen levels stay as they are, which also makes the migration safe to repeat.
UPDATE settings SET alert_sensitivity = mapped.levels
FROM (
  SELECT id, jsonb_build_object(
    'memory', CASE WHEN (value #>> '{thresholds,memory}')::numeric > 15 THEN 'low'
                   WHEN (value #>> '{thresholds,memory}')::numeric < 7.5 THEN 'high'
                   ELSE 'normal' END,
    'cpu', CASE WHEN (value #>> '{thresholds,cpu}')::numeric > 50 THEN 'low'
                WHEN (value #>> '{thresholds,cpu}')::numeric < 32.5 THEN 'high'
                ELSE 'normal' END,
    'io', CASE WHEN (value #>> '{thresholds,io}')::numeric > 37.5 THEN 'low'
               WHEN (value #>> '{thresholds,io}')::numeric < 25 THEN 'high'
               ELSE 'normal' END,
    'temperature', 'normal',
    'disk', 'normal'
  ) AS levels
  FROM settings
) AS mapped
WHERE settings.id = mapped.id
  AND settings.alert_sensitivity IS NULL
  AND mapped.levels <> '{"memory":"normal","cpu":"normal","io":"normal","temperature":"normal","disk":"normal"}'::jsonb;

-- Down Migration
-- The thresholds were not touched, so there is nothing to restore.
SELECT 1;

-- Up Migration
-- T47: settings gain the tracking pause. The Settings schema requires `trackingPaused` and is
-- strict, so a stored row from before this migration would fail every read. Only rows without the
-- key are touched, so a saved pause is never undone and the migration is safe to repeat.
UPDATE settings SET value = value || '{"trackingPaused": false}'::jsonb WHERE NOT (value ? 'trackingPaused');

-- Down Migration
-- The key is not removed: rolling back past this release is not supported for stored settings.
SELECT 1;

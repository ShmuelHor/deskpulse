-- Up Migration
-- T85: the alert sensitivity the user chose per resource; NULL means `normal` everywhere.
-- A column of its own, not a key in `value`: the previous gateway parses `value` strictly, so after
-- a rollback a new key there would fail every settings read. It never selects this column, and its
-- writes leave it as it is.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS alert_sensitivity jsonb;

-- Down Migration
ALTER TABLE settings DROP COLUMN IF EXISTS alert_sensitivity;

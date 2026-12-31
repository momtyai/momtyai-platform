ALTER TABLE momty.marketplace_settings ADD COLUMN delivery_zones TEXT;
ALTER TABLE momty.marketplace_settings ADD COLUMN zones_revision INTEGER NOT NULL DEFAULT 0;

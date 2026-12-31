ALTER TABLE marketplace_settings ADD COLUMN delivery_zones TEXT;
--> statement-breakpoint
ALTER TABLE marketplace_settings ADD COLUMN zones_revision INTEGER NOT NULL DEFAULT 0;

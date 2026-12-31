-- No pilot or historical prices are copied into live checkout.
ALTER TABLE marketplace_settings ADD COLUMN manual_damascus_syp INTEGER CHECK (manual_damascus_syp BETWEEN 0 AND 9999999);
--> statement-breakpoint
ALTER TABLE marketplace_settings ADD COLUMN manual_rif_syp INTEGER CHECK (manual_rif_syp BETWEEN 0 AND 9999999);

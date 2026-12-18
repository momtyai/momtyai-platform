ALTER TABLE sellers ADD COLUMN shop_slug TEXT;
--> statement-breakpoint
UPDATE sellers SET shop_slug = lower(hex(randomblob(16))) WHERE shop_slug IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX idx_sellers_shop_slug ON sellers(shop_slug);

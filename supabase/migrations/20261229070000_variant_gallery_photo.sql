SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

ALTER TABLE product_variants ADD COLUMN photo_key TEXT CHECK (length(photo_key) = 43);

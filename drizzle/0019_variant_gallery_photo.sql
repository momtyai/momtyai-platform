ALTER TABLE product_variants ADD COLUMN photo_key TEXT CHECK (length(photo_key) = 43);

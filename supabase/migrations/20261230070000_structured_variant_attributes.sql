SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

ALTER TABLE product_variants ADD COLUMN attributes TEXT CHECK (attributes IS NULL OR attributes IS JSON OBJECT);
ALTER TABLE order_items ADD COLUMN variant_attributes TEXT CHECK (variant_attributes IS NULL OR variant_attributes IS JSON OBJECT);

CREATE TRIGGER purchased_variant_attributes_immutable
BEFORE UPDATE OF variant_attributes ON order_items
FOR EACH ROW WHEN (NEW.variant_attributes IS DISTINCT FROM OLD.variant_attributes)
EXECUTE FUNCTION protect_purchased_item_snapshot();

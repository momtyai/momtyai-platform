ALTER TABLE product_variants ADD COLUMN attributes TEXT
  CHECK (CASE WHEN attributes IS NULL THEN 1 WHEN json_valid(attributes) THEN json_type(attributes)='object' ELSE 0 END);
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN variant_attributes TEXT
  CHECK (CASE WHEN variant_attributes IS NULL THEN 1 WHEN json_valid(variant_attributes) THEN json_type(variant_attributes)='object' ELSE 0 END);
--> statement-breakpoint
CREATE TRIGGER purchased_variant_attributes_immutable
BEFORE UPDATE OF variant_attributes ON order_items
WHEN NEW.variant_attributes IS NOT OLD.variant_attributes
BEGIN
  SELECT RAISE(ABORT,'purchased_item_snapshot_immutable');
END;

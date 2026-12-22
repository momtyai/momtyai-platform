ALTER TABLE order_items ADD COLUMN purchased_photo TEXT;
--> statement-breakpoint
CREATE TRIGGER purchased_item_snapshot_immutable
BEFORE UPDATE OF name_en,name_ar,variant_id,variant_label,unit_price,commission_bps,purchased_photo ON order_items
WHEN NEW.name_en IS NOT OLD.name_en OR NEW.name_ar IS NOT OLD.name_ar
  OR NEW.variant_id IS NOT OLD.variant_id OR NEW.variant_label IS NOT OLD.variant_label
  OR NEW.unit_price IS NOT OLD.unit_price OR NEW.commission_bps IS NOT OLD.commission_bps
  OR NEW.purchased_photo IS NOT OLD.purchased_photo
BEGIN
  SELECT RAISE(ABORT,'purchased_item_snapshot_immutable');
END;

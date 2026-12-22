SET LOCAL search_path = momty, pg_catalog;

ALTER TABLE order_items ADD COLUMN purchased_photo TEXT;

CREATE FUNCTION protect_purchased_item_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'purchased_item_snapshot_immutable';
END;
$$;

CREATE TRIGGER purchased_item_snapshot_immutable
BEFORE UPDATE OF name_en,name_ar,variant_id,variant_label,unit_price,commission_bps,purchased_photo ON order_items
FOR EACH ROW WHEN (
  ROW(NEW.name_en,NEW.name_ar,NEW.variant_id,NEW.variant_label,NEW.unit_price,NEW.commission_bps,NEW.purchased_photo)
  IS DISTINCT FROM
  ROW(OLD.name_en,OLD.name_ar,OLD.variant_id,OLD.variant_label,OLD.unit_price,OLD.commission_bps,OLD.purchased_photo)
) EXECUTE FUNCTION protect_purchased_item_snapshot();

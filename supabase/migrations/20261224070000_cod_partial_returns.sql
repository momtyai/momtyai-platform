SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

ALTER TABLE order_items
  ADD COLUMN return_quantity INTEGER CHECK (return_quantity BETWEEN 1 AND quantity),
  ADD COLUMN return_restock_quantity INTEGER CHECK (return_restock_quantity BETWEEN 0 AND COALESCE(return_quantity,quantity)),
  ADD CONSTRAINT cod_return_refund_matches_quantity CHECK (
    return_quantity IS NULL OR return_state <> 'approved'
    OR (refund_amount IS NOT NULL AND refund_amount = return_quantity * unit_price)
  );

CREATE OR REPLACE FUNCTION restore_order_stock() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
DECLARE
  restored_quantity INTEGER := NEW.quantity;
BEGIN
  IF NEW.return_state = 'approved' AND OLD.return_state = 'requested' THEN
    restored_quantity := COALESCE(NEW.return_restock_quantity, NEW.return_quantity, NEW.quantity);
  END IF;
  IF NEW.variant_id IS NULL THEN
    UPDATE products SET stock = stock + restored_quantity WHERE id = NEW.product_id;
  ELSE
    UPDATE product_variants SET stock = stock + restored_quantity WHERE id = NEW.variant_id;
  END IF;
  RETURN NEW;
END;
$$;

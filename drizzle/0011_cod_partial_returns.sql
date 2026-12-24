ALTER TABLE order_items ADD COLUMN return_quantity INTEGER CHECK (return_quantity BETWEEN 1 AND quantity);
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN return_restock_quantity INTEGER CHECK (return_restock_quantity BETWEEN 0 AND COALESCE(return_quantity,quantity));
--> statement-breakpoint
CREATE TRIGGER cod_return_refund_matches_quantity BEFORE UPDATE OF return_state,refund_amount ON order_items
WHEN NEW.return_quantity IS NOT NULL AND NEW.return_state='approved'
  AND (NEW.refund_amount IS NULL OR NEW.refund_amount <> NEW.return_quantity * NEW.unit_price)
BEGIN
  SELECT RAISE(ABORT,'cod_return_refund_matches_quantity');
END;
--> statement-breakpoint
DROP TRIGGER return_declined_stock;
--> statement-breakpoint
CREATE TRIGGER return_declined_stock AFTER UPDATE OF state,return_state ON order_items
WHEN (NEW.state='declined' AND OLD.state IN ('requested','accepted')) OR
  (NEW.return_state='approved' AND OLD.return_state='requested' AND NEW.restock_return=1)
BEGIN
 UPDATE products SET stock=stock+CASE WHEN NEW.return_state='approved' AND OLD.return_state='requested'
   THEN COALESCE(NEW.return_restock_quantity,NEW.return_quantity,NEW.quantity) ELSE NEW.quantity END
   WHERE id=NEW.product_id AND NEW.variant_id IS NULL;
 UPDATE product_variants SET stock=stock+CASE WHEN NEW.return_state='approved' AND OLD.return_state='requested'
   THEN COALESCE(NEW.return_restock_quantity,NEW.return_quantity,NEW.quantity) ELSE NEW.quantity END
   WHERE id=NEW.variant_id;
END;

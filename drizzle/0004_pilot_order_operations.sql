ALTER TABLE order_items ADD COLUMN restock_return INTEGER NOT NULL DEFAULT 1 CHECK (restock_return IN (0,1));
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN refund_amount INTEGER;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN refund_recorded_at TEXT;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN operation_actor TEXT;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN operation_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
DROP TRIGGER return_declined_stock;
--> statement-breakpoint
CREATE TRIGGER return_declined_stock AFTER UPDATE OF state,return_state ON order_items
WHEN (NEW.state='declined' AND OLD.state IN ('requested','accepted')) OR
  (NEW.return_state='approved' AND OLD.return_state='requested' AND NEW.restock_return=1)
BEGIN
 UPDATE products SET stock=stock+NEW.quantity WHERE id=NEW.product_id AND NEW.variant_id IS NULL;
 UPDATE product_variants SET stock=stock+NEW.quantity WHERE id=NEW.variant_id;
END;
--> statement-breakpoint
CREATE TRIGGER order_operation_log AFTER UPDATE OF operation_actor ON order_items
WHEN NEW.operation_actor IS NOT NULL AND (NEW.fulfillment IS NOT OLD.fulfillment OR NEW.return_state IS NOT OLD.return_state)
BEGIN
 INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
 VALUES(lower(hex(randomblob(16))),NEW.operation_actor,NEW.id,'order',
  CASE WHEN NEW.return_state IS NOT OLD.return_state THEN 'return_' || NEW.return_state
   ELSE NEW.fulfillment END, NEW.operation_note);
END;

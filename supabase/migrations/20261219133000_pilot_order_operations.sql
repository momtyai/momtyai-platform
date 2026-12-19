SET LOCAL search_path = momty, pg_catalog;

ALTER TABLE order_items ADD COLUMN restock_return INTEGER NOT NULL DEFAULT 1 CHECK (restock_return IN (0,1));
ALTER TABLE order_items ADD COLUMN refund_amount BIGINT;
ALTER TABLE order_items ADD COLUMN refund_recorded_at TIMESTAMPTZ;
ALTER TABLE order_items ADD COLUMN operation_actor TEXT;
ALTER TABLE order_items ADD COLUMN operation_note TEXT NOT NULL DEFAULT '';

DROP TRIGGER return_declined_stock ON order_items;
CREATE TRIGGER return_declined_stock AFTER UPDATE OF state, return_state ON order_items
  FOR EACH ROW WHEN (
    (NEW.state = 'declined' AND OLD.state IN ('requested','accepted')) OR
    (NEW.return_state = 'approved' AND OLD.return_state = 'requested' AND NEW.restock_return = 1)
  ) EXECUTE FUNCTION restore_order_stock();

CREATE FUNCTION log_order_operation() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
    VALUES(gen_random_uuid()::text, NEW.operation_actor, NEW.id, 'order',
      CASE WHEN NEW.return_state IS DISTINCT FROM OLD.return_state THEN 'return_' || NEW.return_state
           ELSE NEW.fulfillment END, NEW.operation_note);
  RETURN NEW;
END;
$$;

CREATE TRIGGER order_operation_log AFTER UPDATE OF operation_actor ON order_items
  FOR EACH ROW WHEN (NEW.operation_actor IS NOT NULL AND
    (NEW.fulfillment IS DISTINCT FROM OLD.fulfillment OR NEW.return_state IS DISTINCT FROM OLD.return_state))
  EXECUTE FUNCTION log_order_operation();

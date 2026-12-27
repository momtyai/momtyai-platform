SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

CREATE TABLE seller_payout_receipts (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 3 AND 120),
  amount BIGINT NOT NULL CHECK (amount > 0),
  paid_on DATE NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (shipment_id, reference)
);

ALTER TABLE seller_payout_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON seller_payout_receipts FROM PUBLIC;

CREATE FUNCTION check_seller_payout_receipt() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
DECLARE
  remitted NUMERIC;
  paid NUMERIC;
BEGIN
  -- Match the locking order of the carrier receipt check for this shipment.
  PERFORM 1 FROM shipments sh JOIN orders o ON o.id = sh.order_id
  WHERE sh.id = NEW.shipment_id AND sh.status = 'delivered'
    AND o.payment_mode = 'cod' AND o.currency = 'SYP'
  FOR NO KEY UPDATE OF sh;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payout_outside_remittance' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(SUM(amount),0) INTO remitted FROM carrier_remittances WHERE shipment_id = NEW.shipment_id;
  SELECT SUM(amount) INTO paid FROM seller_payout_receipts WHERE shipment_id = NEW.shipment_id;
  IF paid > remitted THEN
    RAISE EXCEPTION 'payout_outside_remittance' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seller_payout_receipt_limit
AFTER INSERT ON seller_payout_receipts
FOR EACH ROW EXECUTE FUNCTION check_seller_payout_receipt();

CREATE FUNCTION keep_seller_payout_receipt() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'payout_receipt_immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER seller_payout_receipt_immutable
BEFORE UPDATE OR DELETE ON seller_payout_receipts
FOR EACH ROW EXECUTE FUNCTION keep_seller_payout_receipt();

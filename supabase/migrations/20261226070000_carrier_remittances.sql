SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

CREATE TABLE carrier_remittances (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 3 AND 120),
  amount BIGINT NOT NULL CHECK (amount > 0),
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (shipment_id, reference)
);

ALTER TABLE carrier_remittances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON carrier_remittances FROM PUBLIC;

CREATE FUNCTION check_carrier_remittance() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
DECLARE
  collection BIGINT;
  remitted BIGINT;
BEGIN
  -- Check the total after locking this shipment, including any earlier concurrent receipt.
  -- The no-key lock is compatible with the foreign key's key-share lock.
  SELECT sh.collected INTO collection
  FROM shipments sh JOIN orders o ON o.id = sh.order_id
  WHERE sh.id = NEW.shipment_id AND sh.status = 'delivered'
    AND o.payment_mode = 'cod' AND o.currency = 'SYP'
  FOR NO KEY UPDATE OF sh;

  SELECT SUM(amount) INTO remitted FROM carrier_remittances WHERE shipment_id = NEW.shipment_id;
  IF collection IS NULL OR remitted > collection THEN
    RAISE EXCEPTION 'carrier_remittance_outside_collection' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER carrier_remittance_collection_limit
AFTER INSERT ON carrier_remittances
FOR EACH ROW EXECUTE FUNCTION check_carrier_remittance();

CREATE FUNCTION keep_carrier_remittance() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'carrier_remittance_immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER carrier_remittance_immutable
BEFORE UPDATE OR DELETE ON carrier_remittances
FOR EACH ROW EXECUTE FUNCTION keep_carrier_remittance();

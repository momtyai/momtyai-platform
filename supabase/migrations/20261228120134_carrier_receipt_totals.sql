SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

-- Historical allocations remain immutable. No invented totals or backfill.
CREATE TABLE carrier_cash_receipts (
  reference TEXT PRIMARY KEY CHECK (length(reference) BETWEEN 3 AND 120),
  amount BIGINT NOT NULL CHECK (amount BETWEEN 1 AND 9007199254740991),
  allocated BIGINT NOT NULL DEFAULT 0 CHECK (allocated BETWEEN 0 AND amount),
  received_on DATE NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE carrier_cash_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON carrier_cash_receipts FROM PUBLIC;

CREATE FUNCTION reject_legacy_carrier_receipt_reference() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF NEW.allocated<>0 OR (NOT EXISTS (SELECT 1 FROM carrier_cash_receipts WHERE reference=NEW.reference)
    AND EXISTS (SELECT 1 FROM carrier_remittances WHERE reference=NEW.reference)) THEN
    RAISE EXCEPTION 'carrier_receipt_legacy_reference' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER carrier_cash_receipt_legacy_reference BEFORE INSERT ON carrier_cash_receipts
FOR EACH ROW EXECUTE FUNCTION reject_legacy_carrier_receipt_reference();

CREATE FUNCTION keep_carrier_cash_receipt() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'carrier_receipt_immutable' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER carrier_cash_receipt_immutable BEFORE UPDATE OF reference,amount,received_on,recorded_by,created_at OR DELETE ON carrier_cash_receipts
FOR EACH ROW EXECUTE FUNCTION keep_carrier_cash_receipt();

CREATE INDEX carrier_remittances_reference_idx ON carrier_remittances(reference);
CREATE FUNCTION check_carrier_cash_receipt_balance() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF NEW.allocated<>COALESCE((SELECT SUM(amount) FROM carrier_remittances WHERE reference=OLD.reference),0) THEN
    RAISE EXCEPTION 'carrier_receipt_balance_invalid' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER carrier_cash_receipt_balance_integrity BEFORE UPDATE OF allocated ON carrier_cash_receipts
FOR EACH ROW EXECUTE FUNCTION check_carrier_cash_receipt_balance();

CREATE FUNCTION allocate_carrier_cash_receipt() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  -- This single conditional UPDATE locks the receipt across every shipment.
  -- Concurrent allocations recheck the balance; failures roll back the new remittance.
  UPDATE carrier_cash_receipts SET allocated=allocated+NEW.amount
    WHERE reference=NEW.reference AND amount-allocated>=NEW.amount;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM carrier_cash_receipts WHERE reference=NEW.reference) THEN
      RAISE EXCEPTION 'carrier_receipt_required' USING ERRCODE='23514';
    END IF;
    RAISE EXCEPTION 'carrier_receipt_exhausted' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER carrier_remittance_receipt_limit AFTER INSERT ON carrier_remittances
FOR EACH ROW EXECUTE FUNCTION allocate_carrier_cash_receipt();

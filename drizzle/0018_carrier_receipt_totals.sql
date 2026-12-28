-- A carrier receipt records actual funds received by Momty independently of allocations.
CREATE TABLE carrier_cash_receipts (
  reference TEXT PRIMARY KEY CHECK (length(reference) BETWEEN 3 AND 120),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 9007199254740991),
  allocated INTEGER NOT NULL DEFAULT 0 CHECK (allocated BETWEEN 0 AND amount),
  received_on TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TRIGGER carrier_cash_receipt_legacy_reference BEFORE INSERT ON carrier_cash_receipts
WHEN NEW.allocated<>0 OR (NOT EXISTS (SELECT 1 FROM carrier_cash_receipts WHERE reference=NEW.reference)
 AND EXISTS (SELECT 1 FROM carrier_remittances WHERE reference=NEW.reference))
BEGIN
  SELECT RAISE(ABORT,'carrier_receipt_legacy_reference');
END;
--> statement-breakpoint
CREATE TRIGGER carrier_cash_receipt_immutable_update BEFORE UPDATE OF reference,amount,received_on,recorded_by,created_at ON carrier_cash_receipts
BEGIN
  SELECT RAISE(ABORT,'carrier_receipt_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER carrier_cash_receipt_immutable_delete BEFORE DELETE ON carrier_cash_receipts
BEGIN
  SELECT RAISE(ABORT,'carrier_receipt_immutable');
END;
--> statement-breakpoint
CREATE INDEX carrier_remittances_reference_idx ON carrier_remittances(reference);
--> statement-breakpoint
CREATE TRIGGER carrier_cash_receipt_balance_integrity BEFORE UPDATE OF allocated ON carrier_cash_receipts
WHEN NEW.allocated<>COALESCE((SELECT SUM(amount) FROM carrier_remittances WHERE reference=OLD.reference),0)
BEGIN
  SELECT RAISE(ABORT,'carrier_receipt_balance_invalid');
END;
--> statement-breakpoint
CREATE TRIGGER carrier_remittance_receipt_limit AFTER INSERT ON carrier_remittances
BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM carrier_cash_receipts WHERE reference=NEW.reference)
    THEN RAISE(ABORT,'carrier_receipt_required') END;
  UPDATE carrier_cash_receipts SET allocated=allocated+NEW.amount
    WHERE reference=NEW.reference AND amount-allocated>=NEW.amount;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'carrier_receipt_exhausted') END;
END;

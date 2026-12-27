CREATE TABLE seller_payout_receipts (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 3 AND 120),
  amount INTEGER NOT NULL CHECK (amount > 0),
  paid_on TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (shipment_id, reference)
);
--> statement-breakpoint
CREATE TRIGGER seller_payout_receipt_limit AFTER INSERT ON seller_payout_receipts
WHEN NOT EXISTS (
  SELECT 1 FROM shipments sh JOIN orders o ON o.id = sh.order_id
  WHERE sh.id = NEW.shipment_id AND sh.status = 'delivered'
    AND o.payment_mode = 'cod' AND o.currency = 'SYP'
    AND COALESCE((SELECT SUM(amount) FROM carrier_remittances WHERE shipment_id = NEW.shipment_id),0)
        >= (SELECT SUM(amount) FROM seller_payout_receipts WHERE shipment_id = NEW.shipment_id)
)
BEGIN
  SELECT RAISE(ABORT,'payout_outside_remittance');
END;
--> statement-breakpoint
CREATE TRIGGER seller_payout_receipt_immutable_update BEFORE UPDATE ON seller_payout_receipts
BEGIN
  SELECT RAISE(ABORT,'payout_receipt_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER seller_payout_receipt_immutable_delete BEFORE DELETE ON seller_payout_receipts
BEGIN
  SELECT RAISE(ABORT,'payout_receipt_immutable');
END;

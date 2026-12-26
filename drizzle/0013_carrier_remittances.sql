CREATE TABLE carrier_remittances (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 3 AND 120),
  amount INTEGER NOT NULL CHECK (amount > 0),
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (shipment_id, reference)
);
--> statement-breakpoint
CREATE TRIGGER carrier_remittance_collection_limit AFTER INSERT ON carrier_remittances
WHEN NOT EXISTS (
  SELECT 1 FROM shipments sh JOIN orders o ON o.id = sh.order_id
  WHERE sh.id = NEW.shipment_id AND sh.status = 'delivered' AND o.payment_mode = 'cod' AND o.currency = 'SYP'
    AND sh.collected >= (SELECT SUM(amount) FROM carrier_remittances WHERE shipment_id = NEW.shipment_id)
)
BEGIN
  SELECT RAISE(ABORT,'carrier_remittance_outside_collection');
END;
--> statement-breakpoint
CREATE TRIGGER carrier_remittance_immutable_update BEFORE UPDATE ON carrier_remittances
BEGIN
  SELECT RAISE(ABORT,'carrier_remittance_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER carrier_remittance_immutable_delete BEFORE DELETE ON carrier_remittances
BEGIN
  SELECT RAISE(ABORT,'carrier_remittance_immutable');
END;

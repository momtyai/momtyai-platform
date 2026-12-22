SET LOCAL search_path = momty, pg_catalog;

ALTER TABLE marketplace_settings ADD COLUMN delivery_damascus_syp INTEGER CHECK (delivery_damascus_syp BETWEEN 0 AND 9999999);
ALTER TABLE marketplace_settings ADD COLUMN delivery_rif_dimashq_syp INTEGER CHECK (delivery_rif_dimashq_syp BETWEEN 0 AND 9999999);
CREATE TABLE shipments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','picked_up','out_for_delivery','delivered','delivery_failed','returned','cancelled')),
  subtotal BIGINT NOT NULL,
  delivery BIGINT NOT NULL,
  collected BIGINT,
  carrier_id TEXT,
  operation_id TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (order_id, seller_id)
);
CREATE TABLE shipment_events (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  status TEXT NOT NULL,
  revision INTEGER NOT NULL,
  source TEXT NOT NULL,
  actor TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX shipment_events_history ON shipment_events(shipment_id,revision);

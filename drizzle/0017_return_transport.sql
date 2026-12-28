CREATE TABLE return_transport_events (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES order_items(id),
  revision INTEGER NOT NULL CHECK (revision > 0),
  state TEXT NOT NULL CHECK (state IN ('pickup_scheduled','pickup_failed','picked_up','in_transit')),
  tracking TEXT NOT NULL CHECK (length(tracking) BETWEEN 2 AND 100),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (item_id, revision)
);

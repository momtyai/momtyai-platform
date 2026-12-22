SET LOCAL search_path = momty, pg_catalog;

ALTER TABLE shipments ADD COLUMN seller_received_at TIMESTAMPTZ;
ALTER TABLE shipments ADD COLUMN cancellation_requested_at TIMESTAMPTZ;

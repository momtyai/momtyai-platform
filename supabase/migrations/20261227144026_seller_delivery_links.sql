SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';
CREATE TABLE seller_delivery_links (
 seller_id TEXT PRIMARY KEY REFERENCES sellers(id),
 state TEXT NOT NULL CHECK (state IN ('pending_verification','verified','operational_approved','suspended')),
 sender_id TEXT UNIQUE CHECK (sender_id IS NULL OR length(sender_id) BETWEEN 1 AND 20),
 scope_hash TEXT NOT NULL CHECK (length(scope_hash)=64),
 revision INTEGER NOT NULL CHECK (revision>0),
 operation_id TEXT NOT NULL UNIQUE,
 updated_by TEXT NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (state NOT IN ('verified','operational_approved') OR sender_id IS NOT NULL)
);
ALTER TABLE seller_delivery_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON seller_delivery_links FROM PUBLIC;

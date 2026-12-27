CREATE TABLE seller_delivery_links (
 seller_id TEXT PRIMARY KEY REFERENCES sellers(id),
 state TEXT NOT NULL CHECK (state IN ('pending_verification','verified','operational_approved','suspended')),
 sender_id TEXT UNIQUE CHECK (sender_id IS NULL OR length(sender_id) BETWEEN 1 AND 20),
 scope_hash TEXT NOT NULL CHECK (length(scope_hash)=64),
 revision INTEGER NOT NULL CHECK (revision>0),
 operation_id TEXT NOT NULL UNIQUE,
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (state NOT IN ('verified','operational_approved') OR sender_id IS NOT NULL)
);

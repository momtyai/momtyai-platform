SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';

-- One private default address per existing authenticated account. No backfill.
CREATE TABLE buyer_addresses (
  buyer_id TEXT PRIMARY KEY REFERENCES momty_accounts(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL CHECK (length(recipient_name) BETWEEN 2 AND 120),
  governorate TEXT NOT NULL CHECK (length(governorate) BETWEEN 2 AND 40),
  district TEXT NOT NULL CHECK (length(district) BETWEEN 2 AND 100),
  street_address TEXT NOT NULL CHECK (length(street_address) BETWEEN 5 AND 250),
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 9 AND 20),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE buyer_addresses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON buyer_addresses FROM PUBLIC;

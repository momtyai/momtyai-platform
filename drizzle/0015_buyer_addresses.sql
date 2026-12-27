CREATE TABLE buyer_addresses (
  buyer_id TEXT PRIMARY KEY REFERENCES momty_accounts(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL CHECK (length(recipient_name) BETWEEN 2 AND 120),
  governorate TEXT NOT NULL CHECK (length(governorate) BETWEEN 2 AND 40),
  district TEXT NOT NULL CHECK (length(district) BETWEEN 2 AND 100),
  street_address TEXT NOT NULL CHECK (length(street_address) BETWEEN 5 AND 250),
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 9 AND 20),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

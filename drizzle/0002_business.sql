ALTER TABLE sellers ADD COLUMN description TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE products ADD COLUMN review_state TEXT NOT NULL DEFAULT 'draft'
  CHECK (review_state IN ('draft','pending','approved','rejected'));
--> statement-breakpoint
UPDATE products SET review_state='approved' WHERE state='active';
--> statement-breakpoint
ALTER TABLE products ADD COLUMN review_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE products ADD COLUMN review_revision INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN commission_bps INTEGER NOT NULL DEFAULT 0
  CHECK (commission_bps BETWEEN 0 AND 10000);
--> statement-breakpoint
CREATE TABLE marketplace_settings (
  id INTEGER PRIMARY KEY CHECK (id=1),
  commission_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_bps BETWEEN 0 AND 10000),
  updated_at TEXT,
  updated_by TEXT
);
--> statement-breakpoint
INSERT INTO marketplace_settings(id) VALUES(1);
--> statement-breakpoint
CREATE TABLE seller_agreements (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  signed_name TEXT,
  signed_email TEXT,
  signed_at TEXT,
  withdrawn_at TEXT
);
--> statement-breakpoint
CREATE INDEX idx_agreements_seller ON seller_agreements(seller_id, signed_at);
--> statement-breakpoint
CREATE TABLE favorites (
  buyer_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(buyer_id,product_id)
);
--> statement-breakpoint
CREATE TABLE momty_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, google_sub TEXT UNIQUE);
--> statement-breakpoint
CREATE TABLE momty_sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES momty_accounts(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE momty_email_links (token TEXT PRIMARY KEY, email TEXT NOT NULL, destination TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE momty_auth_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);

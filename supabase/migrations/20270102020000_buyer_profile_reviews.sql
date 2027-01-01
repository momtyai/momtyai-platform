SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';
ALTER TABLE buyer_addresses ADD COLUMN notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=300);
CREATE TABLE signup_delivery (
  token TEXT PRIMARY KEY, email TEXT NOT NULL, address_json TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX signup_delivery_expiry ON signup_delivery(expires);
ALTER TABLE product_reviews ADD COLUMN media_token TEXT;
ALTER TABLE product_reviews ADD COLUMN media_type TEXT CHECK(media_type IN ('image/webp','video/mp4'));
ALTER TABLE product_reviews ADD COLUMN media_body TEXT CHECK(length(media_body)<=3000000);
CREATE UNIQUE INDEX review_media_lookup ON product_reviews(media_token) WHERE media_token IS NOT NULL;
ALTER TABLE signup_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON signup_delivery FROM PUBLIC;

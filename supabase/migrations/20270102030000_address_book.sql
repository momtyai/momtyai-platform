SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';
ALTER TABLE buyer_addresses ADD COLUMN address_book TEXT NOT NULL DEFAULT '{}';

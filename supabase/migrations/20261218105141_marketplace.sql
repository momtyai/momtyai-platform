CREATE SCHEMA momty;
REVOKE ALL ON SCHEMA momty FROM PUBLIC;
SET LOCAL search_path = momty, pg_catalog;

CREATE TABLE sellers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('newborn','feeding','bath')),
  photo TEXT NOT NULL,
  price BIGINT NOT NULL CHECK (price > 0),
  stock INTEGER NOT NULL CHECK (stock >= 0),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','active','hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_products_seller ON products(seller_id, state);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  buyer_id TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'TRY',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_orders_buyer ON orders(buyer_id);

CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price BIGINT NOT NULL CHECK (unit_price > 0),
  state TEXT NOT NULL DEFAULT 'requested' CHECK (state IN ('requested','accepted','completed','declined'))
);

CREATE INDEX idx_order_items_seller ON order_items(seller_id, state);

CREATE INDEX idx_order_items_order ON order_items(order_id);

ALTER TABLE sellers ADD COLUMN shop_slug TEXT;

CREATE UNIQUE INDEX idx_sellers_shop_slug ON sellers(shop_slug);

ALTER TABLE sellers ADD COLUMN description TEXT NOT NULL DEFAULT '';

ALTER TABLE products ADD COLUMN review_state TEXT NOT NULL DEFAULT 'draft'
  CHECK (review_state IN ('draft','pending','approved','rejected'));

UPDATE products SET review_state='approved' WHERE state='active';

ALTER TABLE products ADD COLUMN review_note TEXT NOT NULL DEFAULT '';

ALTER TABLE products ADD COLUMN review_revision INTEGER NOT NULL DEFAULT 0;

ALTER TABLE order_items ADD COLUMN commission_bps INTEGER NOT NULL DEFAULT 0
  CHECK (commission_bps BETWEEN 0 AND 10000);

CREATE TABLE marketplace_settings (
  id INTEGER PRIMARY KEY CHECK (id=1),
  commission_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_bps BETWEEN 0 AND 10000),
  updated_at TIMESTAMPTZ,
  updated_by TEXT
);

INSERT INTO marketplace_settings(id) VALUES(1);

CREATE TABLE seller_agreements (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  signed_name TEXT,
  signed_email TEXT,
  signed_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ
);

CREATE INDEX idx_agreements_seller ON seller_agreements(seller_id, signed_at);

CREATE TABLE favorites (
  buyer_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(buyer_id,product_id)
);

CREATE TABLE momty_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, google_sub TEXT UNIQUE);

CREATE TABLE momty_sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES momty_accounts(id), expires INTEGER NOT NULL);

CREATE TABLE momty_email_links (token TEXT PRIMARY KEY, email TEXT NOT NULL, destination TEXT NOT NULL, expires INTEGER NOT NULL);

CREATE TABLE momty_auth_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);

ALTER TABLE products ADD COLUMN currency TEXT NOT NULL DEFAULT 'TRY';

ALTER TABLE products ADD COLUMN facts TEXT NOT NULL DEFAULT '{}';

CREATE TABLE product_variants (
 id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
 label TEXT NOT NULL, price BIGINT NOT NULL CHECK(price>0), stock INTEGER NOT NULL CHECK(stock>=0),
 UNIQUE(product_id,label)
);

ALTER TABLE orders ADD COLUMN shipping_address TEXT;

ALTER TABLE orders ADD COLUMN payment_mode TEXT;

ALTER TABLE order_items ADD COLUMN variant_id TEXT REFERENCES product_variants(id);

ALTER TABLE order_items ADD COLUMN variant_label TEXT;

ALTER TABLE order_items ADD COLUMN fulfillment TEXT;

ALTER TABLE order_items ADD COLUMN return_state TEXT;

ALTER TABLE order_items ADD COLUMN delivery_fee INTEGER NOT NULL DEFAULT 0;

ALTER TABLE order_items ADD COLUMN tracking TEXT;

CREATE TABLE marketplace_audit (id TEXT PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL,
 kind TEXT NOT NULL, decision TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);

ALTER TABLE sellers ADD COLUMN moderation_actor TEXT;

ALTER TABLE products ADD COLUMN moderation_actor TEXT;

CREATE FUNCTION reserve_order_stock() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  PERFORM 1 FROM products p JOIN sellers s ON s.id = p.seller_id
    JOIN orders o ON o.id = NEW.order_id
    WHERE p.id = NEW.product_id AND p.seller_id = NEW.seller_id
      AND p.state = 'active' AND s.state = 'approved' AND p.currency = o.currency
    FOR UPDATE OF p FOR SHARE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  IF NEW.variant_id IS NULL THEN
    UPDATE products SET stock = stock - NEW.quantity WHERE id = NEW.product_id
      AND stock >= NEW.quantity AND price = NEW.unit_price
      AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = NEW.product_id);
  ELSE
    UPDATE product_variants SET stock = stock - NEW.quantity
      WHERE id = NEW.variant_id AND product_id = NEW.product_id
        AND stock >= NEW.quantity AND price = NEW.unit_price;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER order_item_stock BEFORE INSERT ON order_items
  FOR EACH ROW EXECUTE FUNCTION reserve_order_stock();

CREATE FUNCTION restore_order_stock() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF NEW.variant_id IS NULL THEN
    UPDATE products SET stock = stock + NEW.quantity WHERE id = NEW.product_id;
  ELSE
    UPDATE product_variants SET stock = stock + NEW.quantity WHERE id = NEW.variant_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER return_declined_stock AFTER UPDATE OF state, return_state ON order_items
  FOR EACH ROW WHEN (
    (NEW.state = 'declined' AND OLD.state IN ('requested','accepted')) OR
    (NEW.return_state = 'approved' AND OLD.return_state = 'requested')
  ) EXECUTE FUNCTION restore_order_stock();

CREATE FUNCTION log_seller_moderation() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  INSERT INTO marketplace_audit(id, actor, target, kind, decision)
    VALUES(gen_random_uuid()::text, NEW.moderation_actor, NEW.id, 'seller', NEW.state);
  RETURN NEW;
END;
$$;

CREATE TRIGGER seller_moderation_log AFTER UPDATE OF state ON sellers
  FOR EACH ROW WHEN (NEW.moderation_actor IS NOT NULL AND NEW.state <> OLD.state)
  EXECUTE FUNCTION log_seller_moderation();

CREATE FUNCTION log_product_moderation() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  INSERT INTO marketplace_audit(id, actor, target, kind, decision, note)
    VALUES(gen_random_uuid()::text, NEW.moderation_actor, NEW.id, 'product',
      CASE WHEN NEW.state = 'active' THEN 'approved' WHEN NEW.state = 'hidden' THEN 'hidden' ELSE NEW.review_state END,
      NEW.review_note);
  RETURN NEW;
END;
$$;

CREATE TRIGGER product_moderation_log AFTER UPDATE OF moderation_actor ON products
  FOR EACH ROW WHEN (NEW.moderation_actor IS NOT NULL)
  EXECUTE FUNCTION log_product_moderation();

SET LOCAL search_path = momty, pg_catalog;
ALTER TABLE products DROP CONSTRAINT products_category_check;
ALTER TABLE products ADD CONSTRAINT products_category_check CHECK(category IN ('newborn','feeding','bath','clothing','diapering','nursery','travel','car_seats','toys','safety','maternity'));
ALTER TABLE sellers ADD COLUMN seller_contact TEXT NOT NULL DEFAULT '{}';
ALTER TABLE sellers ADD COLUMN shop_categories TEXT NOT NULL DEFAULT '';
ALTER TABLE sellers ADD COLUMN banner TEXT NOT NULL DEFAULT '';
ALTER TABLE sellers ADD COLUMN logo TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1));
ALTER TABLE products ADD COLUMN paused INTEGER NOT NULL DEFAULT 0 CHECK (paused IN (0,1));
CREATE TABLE campaigns (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, actor TEXT NOT NULL,
  starts_at BIGINT NOT NULL, ends_at BIGINT NOT NULL CHECK (ends_at>starts_at),
  commission_bps INTEGER NOT NULL CHECK (commission_bps BETWEEN 0 AND 9999),
  discount_bps INTEGER NOT NULL CHECK (discount_bps BETWEEN 1 AND 9999),
  cancelled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE campaign_prices (
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  option_key TEXT NOT NULL,
  base_price INTEGER NOT NULL,
  offer_price INTEGER NOT NULL CHECK (offer_price>0 AND offer_price<base_price),
  revision INTEGER NOT NULL,
  PRIMARY KEY (product_id,option_key,campaign_id)
);
ALTER TABLE order_items ADD COLUMN campaign_id TEXT REFERENCES campaigns(id);
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ADD CONSTRAINT no_overlapping_campaigns EXCLUDE USING gist (int8range(starts_at,ends_at,'[)') WITH &&) WHERE (cancelled=0);
CREATE VIEW active_offers WITH (security_invoker=true) AS
 SELECT cp.*,c.commission_bps FROM campaign_prices cp
 JOIN campaigns c ON c.id=cp.campaign_id
 JOIN products prod ON prod.id=cp.product_id AND prod.review_revision=cp.revision
 JOIN marketplace_settings ms ON ms.id=1 AND ms.commission_bps>c.commission_bps
 WHERE c.cancelled=0 AND c.starts_at<=(EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)*1000) AND c.ends_at>(EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)*1000);
CREATE OR REPLACE FUNCTION reserve_order_stock() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  PERFORM 1 FROM products p JOIN sellers s ON s.id = p.seller_id
    JOIN orders o ON o.id = NEW.order_id
    WHERE p.id = NEW.product_id AND p.seller_id = NEW.seller_id
      AND p.state = 'active' AND p.paused=0 AND p.archived=0 AND s.state = 'approved' AND p.currency = o.currency
    FOR UPDATE OF p FOR SHARE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  IF NEW.campaign_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'') AND commission_bps=NEW.commission_bps AND campaign_id=NEW.campaign_id AND offer_price=NEW.unit_price) THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  IF NEW.variant_id IS NULL THEN
    UPDATE products SET stock = stock - NEW.quantity WHERE id = NEW.product_id
      AND stock >= NEW.quantity AND COALESCE((SELECT offer_price FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'')),price) = NEW.unit_price
      AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = NEW.product_id);
  ELSE
    UPDATE product_variants SET stock = stock - NEW.quantity
      WHERE id = NEW.variant_id AND product_id = NEW.product_id
        AND stock >= NEW.quantity AND COALESCE((SELECT offer_price FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'')),price) = NEW.unit_price;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  RETURN NEW;
END;
$$;



CREATE FUNCTION notify_inventory_empty() RETURNS trigger LANGUAGE plpgsql SET search_path=momty,pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME='products' THEN
    INSERT INTO notifications(id,recipient_id,kind,target_id)
      SELECT gen_random_uuid()::text,NEW.seller_id,'seller_product_empty',NEW.id
      WHERE NOT EXISTS(SELECT 1 FROM product_variants WHERE product_id=NEW.id);
  ELSE
    INSERT INTO notifications(id,recipient_id,kind,target_id)
      SELECT gen_random_uuid()::text,p.seller_id,'seller_product_empty',p.id FROM products p
      WHERE p.id=NEW.product_id AND NOT EXISTS(SELECT 1 FROM product_variants WHERE product_id=p.id AND stock>0);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER inventory_empty AFTER UPDATE OF stock ON products
 FOR EACH ROW WHEN (NEW.stock=0 AND OLD.stock>0) EXECUTE FUNCTION notify_inventory_empty();
CREATE TRIGGER option_inventory_empty AFTER UPDATE OF stock ON product_variants
 FOR EACH ROW WHEN (NEW.stock=0 AND OLD.stock>0) EXECUTE FUNCTION notify_inventory_empty();

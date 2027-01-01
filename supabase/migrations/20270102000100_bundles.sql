SET LOCAL search_path = momty, pg_catalog;
CREATE TABLE shopping_features (
 id INTEGER PRIMARY KEY CHECK(id=1),
 bundles INTEGER NOT NULL DEFAULT 1 CHECK(bundles IN (0,1)),
 show_similar INTEGER NOT NULL DEFAULT 1 CHECK(show_similar IN (0,1)),
 complements INTEGER NOT NULL DEFAULT 1 CHECK(complements IN (0,1))
);
INSERT INTO shopping_features(id) VALUES(1);
CREATE TABLE shop_bundles (
 id TEXT PRIMARY KEY, seller_id TEXT NOT NULL REFERENCES sellers(id),
 first_id TEXT NOT NULL REFERENCES products(id), second_id TEXT NOT NULL REFERENCES products(id),
 first_base INTEGER NOT NULL, second_base INTEGER NOT NULL,
 first_net INTEGER NOT NULL CHECK(first_net BETWEEN 1 AND first_base),
 second_net INTEGER NOT NULL CHECK(second_net BETWEEN 1 AND second_base),
 exclusive_stock INTEGER NOT NULL DEFAULT 0 CHECK(exclusive_stock IN (0,1)),
 quantity_limit INTEGER NOT NULL CHECK(quantity_limit>0),
 remaining INTEGER NOT NULL CHECK(remaining BETWEEN 0 AND quantity_limit), enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1)),
 CHECK(first_id<>second_id AND first_net+second_net<first_base+second_base)
);
CREATE INDEX bundles_shop ON shop_bundles(seller_id,remaining);
CREATE INDEX bundles_first ON shop_bundles(first_id);
CREATE INDEX bundles_second ON shop_bundles(second_id);
ALTER TABLE order_items ADD COLUMN bundle_id TEXT REFERENCES shop_bundles(id);
CREATE INDEX order_items_bundle ON order_items(bundle_id);
ALTER TABLE shopping_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_bundles ENABLE ROW LEVEL SECURITY;

CREATE TABLE bundle_campaigns (
  bundle_id TEXT NOT NULL REFERENCES shop_bundles(id),campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  first_price INTEGER NOT NULL CHECK(first_price>0),second_price INTEGER NOT NULL CHECK(second_price>0),
  PRIMARY KEY(bundle_id,campaign_id)
);
CREATE INDEX enrolled_campaign ON bundle_campaigns(campaign_id);
CREATE VIEW priced_bundles WITH (security_invoker=true) AS
 SELECT b.*,COALESCE(x.first_price,b.first_net) AS effective_first,COALESCE(x.second_price,b.second_net) AS effective_second,
 x.campaign_id,x.title,x.ends_at,x.commission_bps FROM shop_bundles b LEFT JOIN (
 SELECT bc.*,c.title,c.ends_at,c.commission_bps FROM bundle_campaigns bc JOIN campaigns c ON bc.campaign_id=c.id
 JOIN marketplace_settings ms ON ms.id=1 AND ms.commission_bps>c.commission_bps
 WHERE c.cancelled=0 AND c.starts_at<=(EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)*1000) AND c.ends_at>(EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)*1000)
 AND bc.first_price+bc.second_price<=(SELECT (sb.first_net+sb.second_net)*(10000.0-c.discount_bps)/10000 FROM shop_bundles sb WHERE sb.id=bc.bundle_id)
 ) x ON x.bundle_id=b.id;
CREATE VIEW bundle_holds WITH (security_invoker=true) AS
 SELECT b.id,b.first_id,b.second_id,b.remaining FROM shop_bundles b JOIN shopping_features f ON f.id=1
 JOIN products p1 ON p1.id=b.first_id JOIN products p2 ON p2.id=b.second_id
 WHERE b.exclusive_stock=1 AND b.enabled=1 AND b.blocked=0 AND f.bundles=1 AND b.remaining>0
 AND p1.price=b.first_base AND p2.price=b.second_base AND p1.paused=0 AND p2.paused=0
 AND p1.archived=0 AND p2.archived=0 AND p1.state='active' AND p2.state='active'
 AND p1.stock>0 AND p2.stock>0;
ALTER TABLE bundle_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bundle_campaigns,priced_bundles,bundle_holds,shopping_features,shop_bundles FROM PUBLIC;

CREATE OR REPLACE FUNCTION reserve_order_stock() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  PERFORM 1 FROM products p JOIN sellers s ON s.id = p.seller_id
    JOIN orders o ON o.id = NEW.order_id
    WHERE p.id = NEW.product_id AND p.seller_id = NEW.seller_id
      AND p.state = 'active' AND p.paused=0 AND p.archived=0 AND s.state = 'approved' AND p.currency = o.currency
    FOR UPDATE OF p FOR SHARE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  IF NEW.bundle_id IS NULL AND NEW.campaign_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'') AND commission_bps=NEW.commission_bps AND campaign_id=NEW.campaign_id AND offer_price=NEW.unit_price) THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  IF NEW.variant_id IS NULL THEN
    UPDATE products SET stock = stock - NEW.quantity WHERE id = NEW.product_id
      AND stock >= NEW.quantity AND stock-NEW.quantity>=COALESCE((SELECT SUM(h.remaining) FROM bundle_holds h WHERE NEW.product_id IN (h.first_id,h.second_id)),0)
      AND ((NEW.bundle_id IS NULL AND COALESCE((SELECT offer_price FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'')),price) = NEW.unit_price) OR EXISTS(SELECT 1 FROM priced_bundles b JOIN shopping_features f ON f.id=1
      WHERE b.id=NEW.bundle_id AND b.seller_id=NEW.seller_id AND f.bundles=1 AND b.enabled=1 AND b.blocked=0
      AND NEW.variant_id IS NULL AND ((NEW.campaign_id IS NULL AND b.campaign_id IS NULL)
       OR (NEW.campaign_id=b.campaign_id AND NEW.commission_bps=b.commission_bps))
      AND ((b.first_id=NEW.product_id AND b.first_base=products.price AND b.effective_first=NEW.unit_price)
        OR (b.second_id=NEW.product_id AND b.second_base=products.price AND b.effective_second=NEW.unit_price))))
      AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = NEW.product_id);
  ELSE
    UPDATE product_variants SET stock = stock - NEW.quantity
      WHERE NEW.bundle_id IS NULL AND id = NEW.variant_id AND product_id = NEW.product_id
        AND stock >= NEW.quantity AND COALESCE((SELECT offer_price FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'')),price) = NEW.unit_price;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  RETURN NEW;
END;
$$;

-- Serialize allocation against checkout and other reservations for the same products.
CREATE FUNCTION check_bundle_capacity() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF NEW.enabled=1 AND NEW.blocked=0 AND NEW.remaining>0 THEN
    PERFORM 1 FROM products WHERE id IN (NEW.first_id,NEW.second_id) ORDER BY id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM products p WHERE p.id IN (NEW.first_id,NEW.second_id)
       AND (p.seller_id<>NEW.seller_id OR
       (NEW.exclusive_stock=1 AND p.stock<NEW.remaining+COALESCE((
        SELECT SUM(h.remaining) FROM bundle_holds h WHERE h.id<>NEW.id AND p.id IN (h.first_id,h.second_id)),0))))
    THEN RAISE EXCEPTION 'bundle_stock'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bundle_capacity BEFORE INSERT OR UPDATE OF enabled,blocked ON shop_bundles
FOR EACH ROW EXECUTE FUNCTION check_bundle_capacity();
REVOKE EXECUTE ON FUNCTION check_bundle_capacity() FROM PUBLIC;

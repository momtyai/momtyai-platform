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
CREATE TRIGGER no_overlapping_campaigns BEFORE INSERT ON campaigns
BEGIN
 SELECT CASE WHEN EXISTS (SELECT 1 FROM campaigns WHERE cancelled=0 AND starts_at<NEW.ends_at AND ends_at>NEW.starts_at) THEN RAISE(ABORT,'campaign_overlap') END;
END;
CREATE VIEW active_offers AS
 SELECT cp.*,c.commission_bps FROM campaign_prices cp
 JOIN campaigns c ON c.id=cp.campaign_id
 JOIN products prod ON prod.id=cp.product_id AND prod.review_revision=cp.revision
 JOIN marketplace_settings ms ON ms.id=1 AND ms.commission_bps>c.commission_bps
 WHERE c.cancelled=0 AND c.starts_at<=(unixepoch()*1000) AND c.ends_at>(unixepoch()*1000);
DROP TRIGGER order_item_stock;
--> statement-breakpoint
CREATE TRIGGER order_item_stock BEFORE INSERT ON order_items
BEGIN
 SELECT CASE WHEN NEW.campaign_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'') AND commission_bps=NEW.commission_bps AND campaign_id=NEW.campaign_id AND offer_price=NEW.unit_price) THEN RAISE(ABORT,'product_unavailable') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM products p JOIN sellers s ON s.id=p.seller_id
  JOIN orders o ON o.id=NEW.order_id WHERE p.id=NEW.product_id AND p.seller_id=NEW.seller_id
  AND p.state='active' AND p.paused=0 AND p.archived=0 AND s.state='approved' AND p.currency=o.currency) THEN RAISE(ABORT,'product_unavailable') END;
 UPDATE products SET stock=stock-NEW.quantity WHERE id=NEW.product_id AND NEW.variant_id IS NULL
  AND stock>=NEW.quantity AND COALESCE((SELECT offer_price FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'')),price)=NEW.unit_price AND NOT EXISTS(SELECT 1 FROM product_variants WHERE product_id=NEW.product_id);
 SELECT CASE WHEN NEW.variant_id IS NULL AND changes()<>1 THEN RAISE(ABORT,'product_unavailable') END;
 UPDATE product_variants SET stock=stock-NEW.quantity WHERE id=NEW.variant_id AND product_id=NEW.product_id
  AND stock>=NEW.quantity AND COALESCE((SELECT offer_price FROM active_offers WHERE product_id=NEW.product_id AND option_key=COALESCE(NEW.variant_id,'')),price)=NEW.unit_price;
 SELECT CASE WHEN NEW.variant_id IS NOT NULL AND changes()<>1 THEN RAISE(ABORT,'product_unavailable') END;
END;

CREATE TRIGGER inventory_empty AFTER UPDATE OF stock ON products
 WHEN NEW.stock=0 AND OLD.stock>0 AND NOT EXISTS(SELECT 1 FROM product_variants WHERE product_id=NEW.id)
BEGIN
 INSERT INTO notifications(id,recipient_id,kind,target_id) VALUES(lower(hex(randomblob(16))),NEW.seller_id,'seller_product_empty',NEW.id);
END;
CREATE TRIGGER option_inventory_empty AFTER UPDATE OF stock ON product_variants
 WHEN NEW.stock=0 AND OLD.stock>0 AND NOT EXISTS(SELECT 1 FROM product_variants WHERE product_id=NEW.product_id AND stock>0)
BEGIN
 INSERT INTO notifications(id,recipient_id,kind,target_id) SELECT lower(hex(randomblob(16))),seller_id,'seller_product_empty',id FROM products WHERE id=NEW.product_id;
END;

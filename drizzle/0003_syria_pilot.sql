ALTER TABLE products ADD COLUMN currency TEXT NOT NULL DEFAULT 'TRY';
--> statement-breakpoint
ALTER TABLE products ADD COLUMN facts TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
CREATE TABLE product_variants (
 id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
 label TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0), stock INTEGER NOT NULL CHECK(stock>=0),
 UNIQUE(product_id,label)
);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN shipping_address TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN payment_mode TEXT;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN variant_id TEXT REFERENCES product_variants(id);
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN variant_label TEXT;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN fulfillment TEXT;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN return_state TEXT;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN delivery_fee INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN tracking TEXT;
--> statement-breakpoint
CREATE TABLE marketplace_audit (id TEXT PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL,
 kind TEXT NOT NULL, decision TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
ALTER TABLE sellers ADD COLUMN moderation_actor TEXT;
--> statement-breakpoint
ALTER TABLE products ADD COLUMN moderation_actor TEXT;
--> statement-breakpoint
CREATE TRIGGER seller_moderation_log AFTER UPDATE OF state ON sellers
WHEN NEW.moderation_actor IS NOT NULL AND NEW.state<>OLD.state
BEGIN
 INSERT INTO marketplace_audit(id,actor,target,kind,decision) VALUES(lower(hex(randomblob(16))),NEW.moderation_actor,NEW.id,'seller',NEW.state);
END;
--> statement-breakpoint
CREATE TRIGGER product_moderation_log AFTER UPDATE OF moderation_actor ON products
WHEN NEW.moderation_actor IS NOT NULL
BEGIN
 INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
 VALUES(lower(hex(randomblob(16))),NEW.moderation_actor,NEW.id,'product',
  CASE WHEN NEW.state='active' THEN 'approved' WHEN NEW.state='hidden' THEN 'hidden' ELSE NEW.review_state END,NEW.review_note);
END;
--> statement-breakpoint
DROP TRIGGER order_item_stock;
--> statement-breakpoint
CREATE TRIGGER order_item_stock BEFORE INSERT ON order_items
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM products p JOIN sellers s ON s.id=p.seller_id
  JOIN orders o ON o.id=NEW.order_id WHERE p.id=NEW.product_id AND p.seller_id=NEW.seller_id
  AND p.state='active' AND s.state='approved' AND p.currency=o.currency) THEN RAISE(ABORT,'product_unavailable') END;
 UPDATE products SET stock=stock-NEW.quantity WHERE id=NEW.product_id AND NEW.variant_id IS NULL
  AND stock>=NEW.quantity AND price=NEW.unit_price AND NOT EXISTS(SELECT 1 FROM product_variants WHERE product_id=NEW.product_id);
 SELECT CASE WHEN NEW.variant_id IS NULL AND changes()<>1 THEN RAISE(ABORT,'product_unavailable') END;
 UPDATE product_variants SET stock=stock-NEW.quantity WHERE id=NEW.variant_id AND product_id=NEW.product_id
  AND stock>=NEW.quantity AND price=NEW.unit_price;
 SELECT CASE WHEN NEW.variant_id IS NOT NULL AND changes()<>1 THEN RAISE(ABORT,'product_unavailable') END;
END;
--> statement-breakpoint
DROP TRIGGER return_declined_stock;
--> statement-breakpoint
CREATE TRIGGER return_declined_stock AFTER UPDATE OF state,return_state ON order_items
WHEN (NEW.state='declined' AND OLD.state IN ('requested','accepted')) OR
  (NEW.return_state='approved' AND OLD.return_state='requested')
BEGIN
 UPDATE products SET stock=stock+NEW.quantity WHERE id=NEW.product_id AND NEW.variant_id IS NULL;
 UPDATE product_variants SET stock=stock+NEW.quantity WHERE id=NEW.variant_id;
END;

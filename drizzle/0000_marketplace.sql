CREATE TABLE sellers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','suspended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('newborn','feeding','bath','clothing','diapering','nursery','travel','car_seats','toys','safety','maternity','cosmetics')),
  photo TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  stock INTEGER NOT NULL CHECK (stock >= 0),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','active','hidden')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX idx_products_seller ON products(seller_id, state);
--> statement-breakpoint
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  buyer_id TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'TRY',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX idx_orders_buyer ON orders(buyer_id);
--> statement-breakpoint
CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price > 0),
  state TEXT NOT NULL DEFAULT 'requested' CHECK (state IN ('requested','accepted','completed','declined'))
);
--> statement-breakpoint
CREATE INDEX idx_order_items_seller ON order_items(seller_id, state);
--> statement-breakpoint
CREATE INDEX idx_order_items_order ON order_items(order_id);
--> statement-breakpoint
CREATE TRIGGER order_item_stock BEFORE INSERT ON order_items
BEGIN
  UPDATE products SET stock = stock - NEW.quantity
    WHERE id = NEW.product_id AND seller_id = NEW.seller_id
      AND stock >= NEW.quantity AND price = NEW.unit_price AND state = 'active'
      AND EXISTS (SELECT 1 FROM sellers WHERE id = NEW.seller_id AND state = 'approved');
  SELECT CASE WHEN changes() != 1 THEN RAISE(ABORT, 'product_unavailable') END;
END;
--> statement-breakpoint
CREATE TRIGGER return_declined_stock AFTER UPDATE OF state ON order_items
WHEN NEW.state = 'declined' AND OLD.state IN ('requested','accepted')
BEGIN
  UPDATE products SET stock = stock + NEW.quantity WHERE id = NEW.product_id;
END;

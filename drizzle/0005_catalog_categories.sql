CREATE TABLE catalog_categories (
  slug TEXT PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  parent_slug TEXT REFERENCES catalog_categories(slug),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  in_navigation INTEGER NOT NULL DEFAULT 1 CHECK (in_navigation IN (0, 1))
);
--> statement-breakpoint
INSERT INTO catalog_categories (slug, name_en, name_ar, sort_order) VALUES
  ('newborn', 'Newborn', 'حديثو الولادة', 10),
  ('feeding', 'Feeding', 'الإطعام', 20),
  ('bath', 'Bath time', 'وقت الاستحمام', 30);
--> statement-breakpoint
ALTER TABLE products RENAME COLUMN category TO legacy_category;
--> statement-breakpoint
ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT 'newborn';
--> statement-breakpoint
UPDATE products SET category=legacy_category;
--> statement-breakpoint
ALTER TABLE products DROP COLUMN legacy_category;
--> statement-breakpoint
CREATE INDEX idx_products_category ON products(category);

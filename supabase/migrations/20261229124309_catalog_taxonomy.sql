SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';
CREATE TABLE catalog_categories (
  key TEXT PRIMARY KEY,
  department TEXT NOT NULL CHECK(department IN ('newborn','feeding','care','clothing','toys','gear','maternity')),
  name_en TEXT NOT NULL CHECK(length(name_en) BETWEEN 2 AND 80),
  name_ar TEXT NOT NULL CHECK(length(name_ar) BETWEEN 2 AND 80),
  normalized_en TEXT NOT NULL UNIQUE, normalized_ar TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL CHECK(sort_order BETWEEN 0 AND 10000),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX catalog_categories_active_idx ON catalog_categories(active,department,sort_order,key);
INSERT INTO catalog_categories(key,department,name_en,name_ar,normalized_en,normalized_ar,sort_order,active) VALUES
 ('newborn','newborn','Newborn','حديثو الولادة','newborn','حديثو الولادة',10,1),
 ('feeding','feeding','Feeding','الرضاعة والإطعام','feeding','الرضاعة والاطعام',10,1),
 ('bath','care','Bath time','الاستحمام والعناية','bath time','الاستحمام والعناية',10,1),
 ('diapering','care','Diapering','الحفاضات والتغيير','diapering','الحفاضات والتغيير',20,1),
 ('safety','care','Health & safety','الصحة والسلامة','health & safety','الصحة والسلامة',30,1),
 ('clothing','clothing','Clothing','الملابس والإكسسوارات','clothing','الملابس والاكسسوارات',10,1),
 ('toys','toys','Toys','الألعاب والتعلّم','toys','الالعاب والتعلم',10,1),
 ('nursery','gear','Nursery','النوم وغرفة الطفل','nursery','النوم وغرفة الطفل',10,1),
 ('travel','gear','Travel','العربات والتنقل','travel','العربات والتنقل',20,1),
 ('car_seats','gear','Car seats','مقاعد السيارة','car seats','مقاعد السيارة',30,1),
 ('maternity','maternity','Maternity','مستلزمات الأم','maternity','مستلزمات الام',10,1),
 ('cosmetics','care','Cosmetics','مستحضرات التجميل','cosmetics','مستحضرات التجميل',99,0);

CREATE TABLE seller_category_requests (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  proposed_name TEXT NOT NULL CHECK(length(proposed_name) BETWEEN 2 AND 100),
  normalized_name TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
  resolved_category TEXT REFERENCES catalog_categories(key),
  review_note TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
  decision_token TEXT,
  reviewed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((state='approved' AND resolved_category IS NOT NULL) OR (state<>'approved' AND resolved_category IS NULL)),
  CHECK(state<>'rejected' OR length(review_note)>=2)
);
CREATE UNIQUE INDEX seller_category_request_name_unique ON seller_category_requests(seller_id,normalized_name);
CREATE INDEX seller_category_requests_admin_idx ON seller_category_requests(state,created_at,id);
CREATE INDEX seller_category_requests_seller_idx ON seller_category_requests(seller_id,created_at,id);

ALTER TABLE products DROP CONSTRAINT products_category_check;
ALTER TABLE products ADD CONSTRAINT products_category_fk FOREIGN KEY(category) REFERENCES catalog_categories(key);
ALTER TABLE catalog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_category_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON catalog_categories,seller_category_requests FROM PUBLIC;

CREATE FUNCTION require_active_product_category() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.category=OLD.category THEN RETURN NEW; END IF;
  PERFORM 1 FROM catalog_categories WHERE key=NEW.category AND active=1 FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'category_unavailable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER products_active_category BEFORE INSERT OR UPDATE OF category ON products
FOR EACH ROW EXECUTE FUNCTION require_active_product_category();

CREATE FUNCTION require_active_order_category() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  PERFORM 1 FROM catalog_categories c JOIN products p ON p.category=c.key
    WHERE p.id=NEW.product_id AND c.active=1 FOR SHARE OF c;
  IF NOT FOUND THEN RAISE EXCEPTION 'category_unavailable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER order_active_category BEFORE INSERT ON order_items
FOR EACH ROW EXECUTE FUNCTION require_active_order_category();

CREATE FUNCTION notify_category_request() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO notifications(id,recipient_id,kind,target_id) VALUES
      ('category-request:'||NEW.id,NULL,'admin_category_request',NEW.id);
  ELSIF OLD.state='pending' AND NEW.state<>'pending' THEN
    INSERT INTO notifications(id,recipient_id,kind,target_id) VALUES
      ('category-decision:'||NEW.id,NEW.seller_id,'seller_category_'||NEW.state,NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER category_request_notice AFTER INSERT OR UPDATE OF state ON seller_category_requests
FOR EACH ROW EXECUTE FUNCTION notify_category_request();

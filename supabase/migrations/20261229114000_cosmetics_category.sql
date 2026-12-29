SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';
ALTER TABLE products DROP CONSTRAINT products_category_check;
ALTER TABLE products ADD CONSTRAINT products_category_check
  CHECK(category IN ('newborn','feeding','bath','clothing','diapering','nursery','travel','car_seats','toys','safety','maternity','cosmetics'));

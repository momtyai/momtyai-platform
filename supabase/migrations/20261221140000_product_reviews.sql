SET LOCAL search_path = momty, pg_catalog;

CREATE TABLE product_reviews (
  product_id TEXT NOT NULL REFERENCES products(id),
  buyer_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id, buyer_id)
);

CREATE INDEX idx_product_reviews_recent ON product_reviews(product_id, updated_at DESC, buyer_id);

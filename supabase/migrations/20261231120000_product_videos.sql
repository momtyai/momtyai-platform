SET LOCAL search_path = momty, pg_catalog;
CREATE TABLE product_videos (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 3000000)
);
ALTER TABLE product_videos ENABLE ROW LEVEL SECURITY;

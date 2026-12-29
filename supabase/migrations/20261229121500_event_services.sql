SET LOCAL search_path = momty, pg_catalog;
SET LOCAL lock_timeout = '5s';
CREATE TABLE event_services (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  event_type TEXT NOT NULL CHECK(event_type IN ('gender-reveal','baby-shower','newborn-welcome','first-birthday','aqiqah')),
  title_en TEXT NOT NULL, title_ar TEXT NOT NULL,
  description_en TEXT NOT NULL, description_ar TEXT NOT NULL,
  city TEXT NOT NULL, photos TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected','hidden')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  review_note TEXT NOT NULL DEFAULT '',
  moderation_actor TEXT, moderated_at TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX event_services_public_idx ON event_services(state,event_type,updated_at);
CREATE INDEX event_services_seller_idx ON event_services(seller_id,updated_at);
ALTER TABLE event_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON event_services FROM PUBLIC;

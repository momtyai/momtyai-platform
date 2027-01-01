-- Before scaling the native clients: cover the foreign keys identified by the
-- production database advisor. Existing composite PKs have the FK in a
-- non-leading position; the indexes below do not duplicate a leading key.
-- No row, access policy, constraint or application setting is changed.
SET LOCAL lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS campaign_prices_campaign_id_idx ON momty.campaign_prices (campaign_id);
CREATE INDEX IF NOT EXISTS favorites_product_id_idx ON momty.favorites (product_id);
CREATE INDEX IF NOT EXISTS momty_sessions_account_id_idx ON momty.momty_sessions (account_id);
CREATE INDEX IF NOT EXISTS notification_reads_notification_id_idx ON momty.notification_reads (notification_id);
CREATE INDEX IF NOT EXISTS order_items_campaign_id_idx ON momty.order_items (campaign_id);
CREATE INDEX IF NOT EXISTS order_items_product_id_idx ON momty.order_items (product_id);
CREATE INDEX IF NOT EXISTS order_items_variant_id_idx ON momty.order_items (variant_id);
CREATE INDEX IF NOT EXISTS products_category_idx ON momty.products (category);
CREATE INDEX IF NOT EXISTS seller_category_requests_resolved_category_idx ON momty.seller_category_requests (resolved_category);
CREATE INDEX IF NOT EXISTS shipments_seller_id_idx ON momty.shipments (seller_id);

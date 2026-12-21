CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  recipient_id TEXT,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX idx_notifications_recipient ON notifications(recipient_id, created_at DESC, id);
--> statement-breakpoint
CREATE TABLE notification_reads (
  account_id TEXT NOT NULL,
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  PRIMARY KEY(account_id, notification_id)
);
--> statement-breakpoint
CREATE TRIGGER notify_sellers_insert AFTER INSERT ON sellers
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NULL, 'admin_store_review', NEW.id
  WHERE NEW.state='pending';
END;
--> statement-breakpoint
CREATE TRIGGER notify_sellers_update AFTER UPDATE ON sellers
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NEW.id, 'seller_store_' || NEW.state, NEW.id
  WHERE OLD.state <> NEW.state AND NEW.state IN ('approved','suspended');
END;
--> statement-breakpoint
CREATE TRIGGER notify_products_insert AFTER INSERT ON products
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NULL, 'admin_product_review', NEW.id
  WHERE NEW.review_state='pending';
END;
--> statement-breakpoint
CREATE TRIGGER notify_products_update AFTER UPDATE ON products
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NULL, 'admin_product_review', NEW.id
  WHERE NEW.review_state='pending' AND OLD.review_revision <> NEW.review_revision;
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NEW.seller_id, 'seller_product_' || NEW.review_state, NEW.id
  WHERE OLD.review_state='pending' AND NEW.review_state IN ('approved','rejected');
END;
--> statement-breakpoint
CREATE TRIGGER notify_orders_insert AFTER INSERT ON orders
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NULL, 'admin_order_new', NEW.id
  WHERE TRUE;
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NEW.buyer_id, 'buyer_order_received', NEW.id
  WHERE TRUE;
END;
--> statement-breakpoint
CREATE TRIGGER notify_order_items_insert AFTER INSERT ON order_items
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT 'seller-order:' || NEW.order_id || ':' || NEW.seller_id, NEW.seller_id, 'seller_order_new', NEW.order_id
  WHERE TRUE ON CONFLICT(id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER notify_order_items_update AFTER UPDATE ON order_items
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), (SELECT buyer_id FROM orders WHERE id=NEW.order_id), 'buyer_order_' || COALESCE(NEW.fulfillment,NEW.state), NEW.order_id
  WHERE (NEW.fulfillment IS NOT OLD.fulfillment OR NEW.state <> OLD.state) AND NEW.state <> 'requested';
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), (SELECT buyer_id FROM orders WHERE id=NEW.order_id), 'buyer_return_' || NEW.return_state, NEW.order_id
  WHERE NEW.return_state IS NOT OLD.return_state AND NEW.return_state IN ('approved','rejected');
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NEW.seller_id, 'seller_return_requested', NEW.order_id
  WHERE NEW.return_state IS NOT OLD.return_state AND NEW.return_state='requested';
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NEW.seller_id, 'seller_order_cancelled', NEW.order_id
  WHERE NEW.state='declined' AND OLD.state <> 'declined';
END;
--> statement-breakpoint
CREATE TRIGGER notify_marketplace_audit_insert AFTER INSERT ON marketplace_audit
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NULL, 'admin_cancellation_requested', (SELECT order_id FROM order_items WHERE id=NEW.target)
  WHERE NEW.kind='cancellation_support' AND NEW.decision='requested';
END;
--> statement-breakpoint
CREATE TRIGGER notify_seller_agreements_insert AFTER INSERT ON seller_agreements
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NEW.seller_id, 'seller_agreement_requested', NEW.id
  WHERE TRUE;
END;
--> statement-breakpoint
CREATE TRIGGER notify_seller_agreements_update AFTER UPDATE ON seller_agreements
BEGIN
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  SELECT lower(hex(randomblob(16))), NULL, 'admin_agreement_signed', NEW.id
  WHERE NEW.signed_at IS NOT NULL AND OLD.signed_at IS NULL;
END;

ALTER TABLE sellers ADD COLUMN application_revision INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE sellers ADD COLUMN application_rejection_note TEXT;
--> statement-breakpoint
CREATE TRIGGER seller_application_review AFTER UPDATE OF application_rejection_note ON sellers
WHEN NEW.application_rejection_note IS NOT OLD.application_rejection_note
BEGIN
  INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
  VALUES(lower(hex(randomblob(16))),
    CASE WHEN NEW.application_rejection_note IS NULL THEN NEW.email ELSE NEW.moderation_actor END,
    NEW.id,'seller',CASE WHEN NEW.application_rejection_note IS NULL THEN 'resubmitted' ELSE 'rejected' END,
    COALESCE(NEW.application_rejection_note,''));
  INSERT INTO notifications(id,recipient_id,kind,target_id)
  VALUES(lower(hex(randomblob(16))),
    CASE WHEN NEW.application_rejection_note IS NULL THEN NULL ELSE NEW.id END,
    CASE WHEN NEW.application_rejection_note IS NULL THEN 'admin_store_resubmitted' ELSE 'seller_store_rejected' END,
    NEW.id);
END;

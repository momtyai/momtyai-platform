SET LOCAL search_path = momty, pg_catalog;

ALTER TABLE sellers ADD COLUMN application_revision INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN application_rejection_note TEXT;

CREATE FUNCTION log_seller_application_review() RETURNS trigger
LANGUAGE plpgsql SET search_path = momty, pg_catalog AS $$
BEGIN
  IF NEW.application_rejection_note IS NOT NULL THEN
    INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
    VALUES(gen_random_uuid()::text,NEW.moderation_actor,NEW.id,'seller','rejected',NEW.application_rejection_note);
    INSERT INTO notifications(id,recipient_id,kind,target_id)
    VALUES(gen_random_uuid()::text,NEW.id,'seller_store_rejected',NEW.id);
  ELSE
    INSERT INTO marketplace_audit(id,actor,target,kind,decision)
    VALUES(gen_random_uuid()::text,NEW.email,NEW.id,'seller','resubmitted');
    INSERT INTO notifications(id,recipient_id,kind,target_id)
    VALUES(gen_random_uuid()::text,NULL,'admin_store_resubmitted',NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seller_application_review AFTER UPDATE OF application_rejection_note ON sellers
  FOR EACH ROW WHEN (NEW.application_rejection_note IS DISTINCT FROM OLD.application_rejection_note)
  EXECUTE FUNCTION log_seller_application_review();

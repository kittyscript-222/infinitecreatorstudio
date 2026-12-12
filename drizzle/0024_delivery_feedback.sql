-- An authenticated feedback event can arrive before the send response.
-- Keep unmatched references for one day, without storing raw recipient data.
CREATE TABLE early_feedback(
 ref text PRIMARY KEY, address_hash bytea NOT NULL, reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON early_feedback FROM PUBLIC,studio_app;
ALTER TABLE mail_jobs ADD COLUMN finished_at timestamptz;
CREATE OR REPLACE FUNCTION suppress_delivery(ref text,recipient text,reason text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE w uuid;
BEGIN
 IF reason NOT IN ('bounced','complained') OR length(ref)>200 OR length(recipient)>320 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(ref,971));
 UPDATE mail_jobs SET state=reason WHERE provider_id=ref AND email=recipient AND state='sent' RETURNING workspace_id INTO w;
 IF w IS NULL THEN
  IF NOT EXISTS(SELECT FROM mail_jobs WHERE provider_id=ref) THEN
   INSERT INTO early_feedback(ref,address_hash,reason) VALUES(ref,sha256(convert_to(recipient,'UTF8')),reason) ON CONFLICT DO NOTHING;
  END IF;
  RETURN false;
 END IF;
 UPDATE subscribers SET status='Unsubscribed',updated_at=now() WHERE workspace_id=w AND email=recipient AND status='Subscribed';
 DELETE FROM signups WHERE workspace_id=w AND email=recipient;
 RETURN true;
END $$;
CREATE FUNCTION record_mail_result() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE feedback text;
BEGIN
 IF NEW.state='queued' THEN RETURN NEW; END IF;
 NEW.finished_at=now();
 IF NEW.state='sent' AND NEW.provider_id IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.provider_id,971));
  DELETE FROM early_feedback WHERE ref=NEW.provider_id AND address_hash=sha256(convert_to(NEW.email,'UTF8')) RETURNING reason INTO feedback;
  IF feedback IS NOT NULL THEN
   NEW.state=feedback;
   UPDATE subscribers SET status='Unsubscribed',updated_at=now() WHERE workspace_id=NEW.workspace_id AND email=NEW.email AND status='Subscribed';
   DELETE FROM signups WHERE workspace_id=NEW.workspace_id AND email=NEW.email;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION record_mail_result FROM PUBLIC;
CREATE TRIGGER apply_feedback BEFORE UPDATE OF state ON mail_jobs FOR EACH ROW EXECUTE FUNCTION record_mail_result();
CREATE OR REPLACE FUNCTION expire_studio_records() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 DELETE FROM sessions WHERE expires_at<now();
 DELETE FROM verification_tokens WHERE expires_at<now();
 DELETE FROM instagram_oauth_states WHERE expires<now();
 DELETE FROM invites WHERE expires_at<now()-interval '30 days';
 DELETE FROM signups WHERE created_at<now()-interval '2 days';
 DELETE FROM reply_work WHERE created_at<now()-interval '24 hours';
 DELETE FROM early_feedback WHERE created_at<now()-interval '1 day';
 DELETE FROM mail_jobs WHERE coalesce(finished_at,created_at)<now()-interval '30 days' AND state IN ('skipped','sent','failed','bounced','complained');
 UPDATE purchases SET token_hash=null WHERE expires<now() AND token_hash IS NOT NULL;
 DELETE FROM purchases WHERE paid_at IS NULL AND created_at<now()-interval '30 days';
 DELETE FROM product_files f WHERE NOT active AND created_at<now()-interval '7 days' AND NOT EXISTS(SELECT FROM purchases p WHERE p.file_id=f.id);
 DELETE FROM partner_clicks WHERE created_at<now()-interval '90 days';
 DELETE FROM deletion_receipts WHERE completed_at<now()-interval '90 days';
$$;

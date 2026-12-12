CREATE TABLE kit_accounts(workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,sealed text NOT NULL);
CREATE TABLE kit_work(workspace_id uuid NOT NULL REFERENCES kit_accounts ON DELETE CASCADE, subscriber uuid PRIMARY KEY REFERENCES subscribers ON DELETE CASCADE, remote text, attempts int DEFAULT 0 NOT NULL, due timestamptz DEFAULT now());
CREATE INDEX kit_due ON kit_work(due) WHERE due IS NOT NULL;
ALTER TABLE kit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_work ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON kit_accounts,kit_work TO studio_app;
CREATE POLICY manage_kit ON kit_accounts USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role='owner'));
CREATE POLICY sync_kit ON kit_work USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role='owner'));
CREATE FUNCTION plan_kit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' AND NEW.status='Subscribed' THEN
 INSERT INTO kit_work(workspace_id,subscriber) SELECT workspace_id,NEW.id FROM kit_accounts WHERE workspace_id=NEW.workspace_id;
 ELSIF NEW.status='Unsubscribed' THEN UPDATE kit_work SET due=now(),attempts=0 WHERE subscriber=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_kit AFTER INSERT OR UPDATE OF status ON subscribers FOR EACH ROW EXECUTE FUNCTION plan_kit();
CREATE FUNCTION claim_kit() RETURNS TABLE(workspace uuid,actor uuid,person uuid)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH next AS (SELECT k.subscriber,w.created_by FROM kit_work k JOIN workspaces w ON w.id=k.workspace_id JOIN users u ON u.id=w.created_by
 WHERE k.due<=now() AND NOT u.disabled AND k.attempts<6 ORDER BY k.due LIMIT 25 FOR UPDATE OF k SKIP LOCKED)
 UPDATE kit_work k SET due=now()+interval '10 minutes',attempts=attempts+1 FROM next n WHERE n.subscriber=k.subscriber RETURNING k.workspace_id,n.created_by,k.subscriber
$$;
REVOKE ALL ON FUNCTION plan_kit,claim_kit FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_kit TO studio_app;
CREATE INDEX agent_reminder ON inbox_leads(last_inbound) WHERE NOT paused AND NOT blocked;
CREATE FUNCTION review_quiet_threads() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE total int;
BEGIN
 WITH quiet AS (
 SELECT l.id FROM inbox_leads l JOIN inbox_rules r USING(workspace_id)
 WHERE NOT l.paused AND NOT l.blocked AND l.stage IN ('New','Qualifying','Qualified','Link sent') AND r.enabled AND r.automatic AND l.connection<>'practice'
 AND l.last_inbound BETWEEN now()-interval '24 hours' AND now()-interval '12 hours' AND l.turns>0
 AND EXISTS(SELECT FROM inbox_messages m WHERE m.lead=l.id AND m.workspace_id=l.workspace_id AND m.sent>=l.last_inbound AND m.automated AND m.state='sent')
 LIMIT 200 FOR UPDATE OF l SKIP LOCKED),
 changed AS (UPDATE inbox_leads l SET paused=true,revision=revision+1,stage='Handoff',updated_at=now() FROM quiet q WHERE q.id=l.id RETURNING l.id,l.workspace_id)
 INSERT INTO inbox_messages(workspace_id,lead,event,channel,body,remote,sent,state)
 SELECT workspace_id,id,gen_random_uuid()::text,'Internal','Quiet for 12 hours. Check Instagram before the reply window closes.','',now(),'note' FROM changed;
 GET DIAGNOSTICS total=ROW_COUNT;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION review_quiet_threads FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_quiet_threads TO studio_app;
CREATE FUNCTION expire_studio_records() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 DELETE FROM sessions WHERE expires_at<now();
 DELETE FROM verification_tokens WHERE expires_at<now();
 DELETE FROM instagram_oauth_states WHERE expires<now();
 DELETE FROM invites WHERE expires_at<now()-interval '30 days';
 DELETE FROM signups WHERE created_at<now()-interval '2 days';
 DELETE FROM reply_work WHERE created_at<now()-interval '24 hours';
 DELETE FROM mail_jobs WHERE created_at<now()-interval '30 days' AND state IN ('skipped','sent','failed');
 UPDATE purchases SET token_hash=null WHERE expires<now() AND token_hash IS NOT NULL;
 DELETE FROM purchases WHERE paid_at IS NULL AND created_at<now()-interval '30 days';
 DELETE FROM product_files f WHERE NOT active AND created_at<now()-interval '7 days' AND NOT EXISTS(SELECT FROM purchases p WHERE p.file_id=f.id);
 DELETE FROM partner_clicks WHERE created_at<now()-interval '90 days';
 DELETE FROM deletion_receipts WHERE completed_at<now()-interval '90 days';
$$;
REVOKE ALL ON FUNCTION expire_studio_records FROM PUBLIC;
GRANT EXECUTE ON FUNCTION expire_studio_records TO studio_app;

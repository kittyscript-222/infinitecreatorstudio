CREATE TABLE campaigns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 140),
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 10000),
 created_at timestamptz NOT NULL DEFAULT now(),
 scheduled timestamptz, cancelled timestamptz, recipients int NOT NULL DEFAULT 0,
 UNIQUE(workspace_id,id)
);
CREATE INDEX recent_campaigns ON campaigns(workspace_id,created_at DESC);
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY manage_campaigns ON campaigns USING(workspace_id=current_workspace() AND EXISTS(
 SELECT FROM memberships WHERE user_id=current_actor() AND workspace_id=current_workspace() AND role IN ('owner','admin')));
GRANT SELECT,INSERT,UPDATE,DELETE ON campaigns TO studio_app;
ALTER TABLE mail_jobs ADD COLUMN campaign uuid, ADD COLUMN provider_id text,
 ADD CONSTRAINT campaign_workspace FOREIGN KEY(workspace_id,campaign) REFERENCES campaigns(workspace_id,id) ON DELETE CASCADE;
CREATE INDEX campaign_jobs ON mail_jobs(workspace_id,campaign,state) WHERE campaign IS NOT NULL;
CREATE UNIQUE INDEX provider_mail_reference ON mail_jobs(provider_id) WHERE provider_id IS NOT NULL;
CREATE FUNCTION suppress_delivery(ref text,recipient text,reason text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE w uuid;
BEGIN
 IF reason NOT IN ('bounced','complained') THEN RETURN false; END IF;
 UPDATE mail_jobs SET state=reason WHERE provider_id=ref AND email=recipient AND state='sent' RETURNING workspace_id INTO w;
 IF w IS NULL THEN RETURN false; END IF;
 UPDATE subscribers SET status='Unsubscribed',updated_at=now() WHERE workspace_id=w AND email=recipient AND status='Subscribed';
 DELETE FROM signups WHERE workspace_id=w AND email=recipient;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION suppress_delivery FROM PUBLIC;
GRANT EXECUTE ON FUNCTION suppress_delivery TO studio_app;
CREATE OR REPLACE FUNCTION mail_due_work() RETURNS TABLE(workspace uuid, actor uuid,job uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT w.id,w.created_by,m.id FROM mail_jobs m JOIN workspaces w ON m.workspace_id=w.id JOIN users u ON u.id=w.created_by
 WHERE NOT u.disabled AND m.state='queued' AND m.due<=now() ORDER BY (m.campaign IS NOT NULL),m.due LIMIT 100
$$;

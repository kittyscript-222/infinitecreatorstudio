CREATE TABLE reply_work(
 message uuid PRIMARY KEY REFERENCES inbox_messages ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 lead uuid NOT NULL,rev integer NOT NULL,rule integer NOT NULL,
 due timestamptz DEFAULT now() NOT NULL, created_at timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX reply_work_due ON reply_work(due);
ALTER TABLE reply_work ENABLE ROW LEVEL SECURITY;
GRANT SELECT,UPDATE,DELETE ON reply_work TO studio_app;
CREATE POLICY managed ON reply_work USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
CREATE FUNCTION claim_replies() RETURNS TABLE(workspace uuid, actor uuid, message_id uuid,thread uuid, rev integer,rule integer)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH candidates AS (
 SELECT q.message,w.created_by FROM reply_work q JOIN workspaces w ON q.workspace_id=w.id JOIN users u ON u.id=w.created_by
 WHERE NOT u.disabled AND q.due<=now() ORDER BY q.due LIMIT 10 FOR UPDATE OF q SKIP LOCKED)
 UPDATE reply_work q SET due=now()+interval '5 minutes' FROM candidates c WHERE q.message=c.message
 RETURNING q.workspace_id,c.created_by,q.message,q.lead,q.rev,q.rule
$$;
REVOKE ALL ON FUNCTION claim_replies FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_replies TO studio_app;
CREATE FUNCTION daily_insights() RETURNS TABLE(workspace uuid, actor uuid, account_id text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT w.id,w.created_by,i.account FROM instagram_accounts i JOIN workspaces w ON w.id=i.workspace_id JOIN users u ON u.id=w.created_by
 WHERE i.expires>now() AND NOT u.disabled AND (i.sync IS NULL OR i.sync<now()-interval '24 hours') ORDER BY i.sync NULLS FIRST LIMIT 100
$$;
REVOKE ALL ON FUNCTION daily_insights FROM PUBLIC;
GRANT EXECUTE ON FUNCTION daily_insights TO studio_app;

ALTER TABLE "inbox_messages" ADD COLUMN "automated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inbox_rules" ADD COLUMN "automatic" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE FUNCTION plan_reply() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO reply_work(message,workspace_id,lead,rev,rule)
 SELECT NEW.id,l.workspace_id,l.id,l.revision,r.revision FROM inbox_leads l JOIN inbox_rules r USING(workspace_id)
 WHERE l.workspace_id=NEW.workspace_id AND l.id=NEW.lead AND l.connection<>'practice'
 AND r.automatic AND r.enabled AND NOT l.paused AND NOT l.blocked AND l.last_inbound=NEW.sent AND NEW.sent>=r.updated_at-interval '1 second';
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION plan_reply FROM PUBLIC;
CREATE TRIGGER queue_reply AFTER INSERT ON inbox_messages FOR EACH ROW WHEN (NEW.state='inbound') EXECUTE FUNCTION plan_reply();

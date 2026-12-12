CREATE TABLE "instagram_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"actor" uuid NOT NULL,
	"piece_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"connection" uuid NOT NULL,
	"due" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"lease" uuid,
	"started" timestamp with time zone,
	"remote" text,
	"reason" text
);
--> statement-breakpoint
ALTER TABLE "post_results" ADD COLUMN "external" text;--> statement-breakpoint
ALTER TABLE "instagram_releases" ADD CONSTRAINT "instagram_releases_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "instagram_releases_workspace_id_piece_id_version_index" ON "instagram_releases" USING btree ("workspace_id","piece_id","version");--> statement-breakpoint
CREATE INDEX "instagram_releases_status_due_index" ON "instagram_releases" USING btree ("status","due");--> statement-breakpoint
CREATE INDEX "instagram_releases_connection_started_index" ON "instagram_releases" USING btree ("connection","started");--> statement-breakpoint
CREATE UNIQUE INDEX "post_results_workspace_id_external_index" ON "post_results" USING btree ("workspace_id","external");
--> statement-breakpoint
ALTER TABLE instagram_releases ADD CONSTRAINT release_piece FOREIGN KEY(workspace_id,piece_id) REFERENCES content_pieces(workspace_id,id) ON DELETE CASCADE;
ALTER TABLE instagram_releases ADD CONSTRAINT release_state CHECK(status IN ('queued','preparing','publishing','published','cancelled','failed','unknown'));
ALTER TABLE instagram_releases ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON instagram_releases TO studio_app;
CREATE POLICY managed ON instagram_releases USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
CREATE UNIQUE INDEX account_in_flight ON instagram_releases(connection) WHERE status IN ('preparing','publishing');

CREATE FUNCTION due_instagram() RETURNS TABLE(job uuid,workspace uuid,actor_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT r.id,r.workspace_id,r.actor FROM public.instagram_releases r
 JOIN public.users u ON u.id=r.actor AND NOT u.disabled
 JOIN public.memberships m ON m.workspace_id=r.workspace_id AND m.user_id=u.id AND m.role IN ('owner','admin')
 JOIN public.workspaces w ON w.id=r.workspace_id JOIN public.users owner ON owner.id=w.created_by AND NOT owner.disabled
 WHERE (r.status='queued' AND r.due<=now()) OR (r.status IN ('preparing','publishing') AND r.started<now()-interval '15 minutes')
 ORDER BY r.due LIMIT 50
$$;
REVOKE ALL ON FUNCTION due_instagram FROM PUBLIC;
GRANT EXECUTE ON FUNCTION due_instagram TO studio_app;

-- Release authorization is bound to the saved revision and its exact slot.
CREATE FUNCTION cancel_stale_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.review<>'approved' OR NEW.archived OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for OR NEW.version<>OLD.version THEN
 UPDATE public.instagram_releases SET status='cancelled',reason='Review or schedule changed',updated_at=now()
 WHERE workspace_id=NEW.workspace_id AND piece_id=NEW.id AND status IN ('queued','preparing');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cancel_release AFTER UPDATE ON content_pieces FOR EACH ROW EXECUTE FUNCTION cancel_stale_release();

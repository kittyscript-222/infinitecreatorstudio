CREATE TYPE "public"."review_stage" AS ENUM('draft', 'review', 'changes', 'approved');--> statement-breakpoint
CREATE TABLE "piece_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"piece_id" uuid NOT NULL,
	"actor" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"version" integer NOT NULL,
	"action" text NOT NULL,
	"note" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_pieces" ADD COLUMN "review" "review_stage" DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_pieces" ADD COLUMN "sequence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "piece_activity" ADD CONSTRAINT "piece_activity_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "piece_activity_workspace_id_piece_id_sequence_index" ON "piece_activity" USING btree ("workspace_id","piece_id","sequence");--> statement-breakpoint
CREATE INDEX "content_pieces_workspace_id_archived_updated_at_id_index" ON "content_pieces" USING btree ("workspace_id","archived","updated_at","id");
--> statement-breakpoint
ALTER TABLE piece_activity ADD CONSTRAINT activity_piece FOREIGN KEY (workspace_id,piece_id) REFERENCES content_pieces(workspace_id,id) ON DELETE CASCADE;
ALTER TABLE piece_activity ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON piece_activity TO studio_app;
CREATE POLICY activity_read ON piece_activity FOR SELECT USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
CREATE POLICY activity_write ON piece_activity FOR INSERT WITH CHECK (pg_trigger_depth()=1 AND workspace_id=current_workspace() AND actor=current_actor());

CREATE FUNCTION prepare_piece() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   NEW.review:='draft'; NEW.sequence:=0;
   RETURN NEW;
 END IF;
 NEW.sequence:=OLD.sequence+1;
 IF NEW.version<>OLD.version OR NEW.data IS DISTINCT FROM OLD.data OR NEW.archived<>OLD.archived THEN
   NEW.review:='draft'; NEW.scheduled_for:=NULL; NEW.zone:=NULL;
 END IF;
 IF NEW.review<>OLD.review THEN
  IF NEW.review='review' AND (OLD.review NOT IN ('draft','changes') OR NEW.kind NOT IN ('carousel','reel') OR NEW.archived) THEN
    RAISE EXCEPTION 'Invalid submission';
  END IF;
  IF NEW.review IN ('approved','changes') AND (OLD.review<>'review' OR NOT EXISTS(SELECT FROM memberships WHERE workspace_id=NEW.workspace_id AND user_id=current_actor() AND role IN ('owner','admin'))) THEN
    RAISE EXCEPTION 'Reviewer required';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prepare_piece BEFORE INSERT OR UPDATE ON content_pieces FOR EACH ROW EXECUTE FUNCTION prepare_piece();

CREATE FUNCTION record_piece() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE label text; message text;
BEGIN
 IF current_actor() IS NULL AND current_user <> 'studio_app' THEN RETURN NEW; END IF;
 message:=left(coalesce(current_setting('app.review_note',true),''),1200);
 label:=CASE
 WHEN TG_OP='INSERT' THEN 'Created'
 WHEN NEW.archived<>OLD.archived THEN CASE WHEN NEW.archived THEN 'Archived' ELSE 'Restored' END
 WHEN NEW.version<>OLD.version THEN 'Saved revision'
 WHEN NEW.review<>OLD.review THEN CASE NEW.review WHEN 'approved' THEN 'Approved' WHEN 'changes' THEN 'Requested changes' WHEN 'review' THEN 'Submitted for review' ELSE 'Reopened' END
 WHEN NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for THEN CASE WHEN NEW.scheduled_for IS NULL THEN 'Removed from planner' ELSE 'Planned for '||to_char(NEW.scheduled_for AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI')||' UTC' END
 ELSE 'Commented' END;
 INSERT INTO piece_activity(workspace_id,piece_id,actor,sequence,version,action,note)
 VALUES (NEW.workspace_id,NEW.id,current_actor(),NEW.sequence,NEW.version,label,message);
 RETURN NEW;
END $$;
CREATE TRIGGER record_piece AFTER INSERT OR UPDATE ON content_pieces FOR EACH ROW EXECUTE FUNCTION record_piece();

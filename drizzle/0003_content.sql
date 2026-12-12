CREATE TYPE "public"."piece_kind" AS ENUM('trend', 'idea', 'carousel', 'reel');--> statement-breakpoint
CREATE TABLE "credit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "piece_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"piece_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"learn" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "generation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" uuid NOT NULL,
	"action" text NOT NULL,
	"state" text NOT NULL,
	"result" uuid[],
	"cost" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_pieces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" "piece_kind" NOT NULL,
	"intent" text NOT NULL,
	"title" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"data" jsonb NOT NULL,
	"scheduled_for" timestamp with time zone,
	"zone" text,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "credit_events" ADD CONSTRAINT "credit_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piece_versions" ADD CONSTRAINT "piece_versions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piece_versions" ADD CONSTRAINT "piece_versions_piece_id_content_pieces_id_fk" FOREIGN KEY ("piece_id") REFERENCES "public"."content_pieces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_jobs" ADD CONSTRAINT "generation_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_pieces" ADD CONSTRAINT "content_pieces_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_events_workspace_id_job_kind_index" ON "credit_events" USING btree ("workspace_id","job","kind");--> statement-breakpoint
CREATE INDEX "credit_events_workspace_id_created_at_index" ON "credit_events" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "piece_versions_workspace_id_piece_id_version_index" ON "piece_versions" USING btree ("workspace_id","piece_id","version");--> statement-breakpoint
CREATE INDEX "piece_versions_workspace_id_learn_created_at_index" ON "piece_versions" USING btree ("workspace_id","learn","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "generation_jobs_workspace_id_key_index" ON "generation_jobs" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "generation_jobs_workspace_id_state_index" ON "generation_jobs" USING btree ("workspace_id","state");--> statement-breakpoint
CREATE INDEX "content_pieces_workspace_id_kind_created_at_index" ON "content_pieces" USING btree ("workspace_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "content_pieces_workspace_id_scheduled_for_index" ON "content_pieces" USING btree ("workspace_id","scheduled_for");
--> statement-breakpoint
DO $$
DECLARE tbl text;
BEGIN
FOREACH tbl IN ARRAY ARRAY['content_pieces','piece_versions','credit_events','generation_jobs'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
 EXECUTE format('GRANT SELECT, INSERT ON %I TO studio_app',tbl);
 EXECUTE format('CREATE POLICY tenant_access ON %I USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()))',tbl);
END LOOP;
END $$;
GRANT UPDATE ON content_pieces, generation_jobs TO studio_app;
GRANT UPDATE(learn) ON piece_versions TO studio_app;
CREATE UNIQUE INDEX one_opening_credit ON credit_events(workspace_id) WHERE kind='grant';
ALTER TABLE content_pieces ADD CONSTRAINT unique_scoped_piece UNIQUE(workspace_id,id);
ALTER TABLE piece_versions ADD CONSTRAINT scoped_version FOREIGN KEY (workspace_id,piece_id) REFERENCES content_pieces(workspace_id,id) ON DELETE CASCADE;

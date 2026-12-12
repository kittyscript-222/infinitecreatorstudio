CREATE TABLE "post_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"platform" text NOT NULL,
	"format" text NOT NULL,
	"intent" text NOT NULL,
	"published" timestamp with time zone NOT NULL,
	"reach" integer NOT NULL,
	"likes" integer NOT NULL,
	"saves" integer NOT NULL,
	"shares" integer NOT NULL,
	"comments" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "post_results" ADD CONSTRAINT "post_results_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_results_workspace_id_published_index" ON "post_results" USING btree ("workspace_id","published");
--> statement-breakpoint
ALTER TABLE post_results ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON post_results TO studio_app;
CREATE POLICY tenant_access ON post_results USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));

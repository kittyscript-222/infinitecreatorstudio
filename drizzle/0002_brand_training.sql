CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"currency" text NOT NULL,
	"details" text NOT NULL,
	"goal" text NOT NULL,
	"instructions" text NOT NULL,
	"keyword" text NOT NULL,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "brand_profiles" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "brand_profiles" ADD COLUMN "learn_edits" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offers_workspace_id_created_at_index" ON "offers" USING btree ("workspace_id","created_at");
--> statement-breakpoint
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON offers TO studio_app;
CREATE POLICY tenant_access ON offers USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
ALTER TABLE offers ADD CONSTRAINT valid_price CHECK (price>=0);

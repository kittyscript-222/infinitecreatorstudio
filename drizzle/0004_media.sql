CREATE TABLE "studio_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"label" text NOT NULL,
	"folder" text NOT NULL,
	"pixels" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "studio_images" ADD CONSTRAINT "studio_images_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_images_workspace_id_created_at_index" ON "studio_images" USING btree ("workspace_id","created_at");
--> statement-breakpoint
ALTER TABLE studio_images ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON studio_images TO studio_app;
CREATE POLICY tenant_access ON studio_images USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
ALTER TABLE studio_images ADD CONSTRAINT bounded_image CHECK(octet_length(pixels)<=1500000);

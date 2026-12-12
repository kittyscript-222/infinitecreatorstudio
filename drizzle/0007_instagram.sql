CREATE TABLE "instagram_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account" text NOT NULL,
	"handle" text NOT NULL,
	"sealed" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "instagram_accounts_account_unique" UNIQUE("account")
);
--> statement-breakpoint
CREATE TABLE "instagram_oauth_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"digest" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "instagram_oauth_states_digest_unique" UNIQUE("digest")
);
--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD CONSTRAINT "instagram_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_oauth_states" ADD CONSTRAINT "instagram_oauth_states_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_oauth_states" ADD CONSTRAINT "instagram_oauth_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instagram_accounts_workspace_id_index" ON "instagram_accounts" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "instagram_oauth_states_workspace_id_user_id_index" ON "instagram_oauth_states" USING btree ("workspace_id","user_id");
--> statement-breakpoint
ALTER TABLE instagram_oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE instagram_accounts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON instagram_oauth_states TO studio_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON instagram_accounts TO studio_app;
CREATE POLICY state_owner ON instagram_oauth_states USING (workspace_id=current_workspace() AND user_id=current_actor() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
CREATE POLICY instagram_owner ON instagram_accounts USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));

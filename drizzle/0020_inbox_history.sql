ALTER TABLE "instagram_accounts" ADD COLUMN "history_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inbox_rules" ADD COLUMN "acknowledge" boolean DEFAULT false NOT NULL;
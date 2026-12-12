ALTER TABLE "instagram_accounts" ADD COLUMN "refreshed" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD COLUMN "retry" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD COLUMN "sync" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD COLUMN "problem" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE FUNCTION due_refresh() RETURNS TABLE(account_id text,workspace uuid,actor_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT i.account,i.workspace_id,w.created_by FROM public.instagram_accounts i
 JOIN public.workspaces w ON w.id=i.workspace_id JOIN public.users u ON u.id=w.created_by AND NOT u.disabled
 WHERE i.expires BETWEEN now() AND now()+interval '10 days' AND i.refreshed < now()-interval '24 hours' AND (i.retry IS NULL OR i.retry < now())
 ORDER BY i.expires LIMIT 100
$$;
REVOKE ALL ON FUNCTION due_refresh FROM PUBLIC;
GRANT EXECUTE ON FUNCTION due_refresh TO studio_app;

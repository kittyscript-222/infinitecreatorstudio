ALTER TABLE public.instagram_accounts
  ADD COLUMN insights_issue text CHECK (insights_issue IN
    ('access','permissions','limits','temporary','storage','metrics','partial'));

-- Keep daily imports for completed accounts. Retry interrupted requests after
-- the cooldown, backing off for persistent or rate-limited errors.
CREATE OR REPLACE FUNCTION public.daily_insights()
RETURNS TABLE(workspace uuid, actor uuid, account_id text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT w.id,w.created_by,i.account
 FROM public.instagram_accounts i
 JOIN public.workspaces w ON w.id=i.workspace_id
 JOIN public.users u ON u.id=w.created_by
 WHERE i.expires>now() AND NOT u.disabled AND (
   i.sync IS NULL OR i.sync < now()-interval '24 hours'
   OR ((i.insights_at IS NULL OR i.insights_at<i.sync)
     AND i.sync < now() - CASE
       WHEN i.insights_issue IS NULL THEN interval '10 minutes'
       WHEN i.insights_issue IN ('temporary','storage') THEN interval '1 hour'
       WHEN i.insights_issue='limits' THEN interval '6 hours'
       ELSE interval '24 hours' END)
 )
 ORDER BY i.sync NULLS FIRST LIMIT 100
$$;
REVOKE ALL ON FUNCTION public.daily_insights FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.daily_insights TO studio_app;

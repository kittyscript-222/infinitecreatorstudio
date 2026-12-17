CREATE TABLE public.email_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
 settings jsonb NOT NULL,
 steps jsonb NOT NULL CHECK(jsonb_typeof(steps)='array' AND jsonb_array_length(steps) BETWEEN 0 AND 6),
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 scheduled timestamptz, cancelled timestamptz,
 UNIQUE(workspace_id,id)
);
ALTER TABLE public.campaigns ADD COLUMN flow_id uuid,
 ADD CONSTRAINT campaign_flow FOREIGN KEY(workspace_id,flow_id) REFERENCES public.email_plans(workspace_id,id);
CREATE INDEX campaign_flow_idx ON public.campaigns(workspace_id,flow_id) WHERE flow_id IS NOT NULL;
ALTER TABLE public.email_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_plans FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON public.email_plans FROM %I',r);
    END IF;
  END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.email_plans TO studio_app;
CREATE POLICY manage_email_plans ON public.email_plans USING (
 workspace_id=current_workspace() AND EXISTS (
 SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin'))
);

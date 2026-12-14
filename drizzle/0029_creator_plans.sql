CREATE TABLE public.creator_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
 author uuid NOT NULL REFERENCES public.users ON DELETE CASCADE,
 brand text NOT NULL CHECK(length(brand) BETWEEN 1 AND 64),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 goal text NOT NULL CHECK(length(goal)<=240),
 plan jsonb NOT NULL CHECK(jsonb_typeof(plan)='object' AND octet_length(plan::text)<=60000),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_plans_recent ON public.creator_plans(workspace_id,author,brand,updated_at DESC);
ALTER TABLE public.creator_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal ON public.creator_plans USING (
 workspace_id=current_workspace() AND author=current_actor()
 AND EXISTS (SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor())
);
REVOKE ALL ON public.creator_plans FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
 FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
  EXECUTE format('REVOKE ALL ON public.creator_plans FROM %I',api_role);
 END LOOP;
END $$;
GRANT SELECT,INSERT,DELETE ON public.creator_plans TO studio_app;
GRANT UPDATE(name,goal,plan,revision,updated_at) ON public.creator_plans TO studio_app;

CREATE TABLE public.customer_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
 answers jsonb NOT NULL CHECK (jsonb_typeof(answers)='object' AND octet_length(answers::text) <= 50000),
 archived boolean NOT NULL DEFAULT false,
 UNIQUE(workspace_id,id)
);
CREATE UNIQUE INDEX customer_active_name ON public.customer_profiles(workspace_id,lower(name)) WHERE NOT archived;
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY readers ON public.customer_profiles FOR SELECT USING (
 workspace_id=current_workspace() AND EXISTS (SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
CREATE POLICY managers ON public.customer_profiles FOR ALL USING (
 workspace_id=current_workspace() AND EXISTS (SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
REVOKE ALL ON public.customer_profiles FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
 FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
  EXECUTE format('REVOKE ALL ON public.customer_profiles FROM %I',api_role);
 END LOOP;
END $$;
GRANT SELECT, INSERT ON public.customer_profiles TO studio_app;
GRANT UPDATE (name,answers,updated_at,revision,archived) ON public.customer_profiles TO studio_app;
ALTER TABLE public.offers ADD COLUMN avatar_id uuid,
 ADD CONSTRAINT offer_customer_fk FOREIGN KEY (workspace_id,avatar_id) REFERENCES public.customer_profiles(workspace_id,id);
ALTER TABLE public.instagram_accounts ADD COLUMN insights_at timestamptz;

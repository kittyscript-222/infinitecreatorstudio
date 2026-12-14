CREATE TABLE public.account_kits (
 workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
 brand text NOT NULL CHECK(length(brand) BETWEEN 1 AND 64),
 kit jsonb NOT NULL CHECK(jsonb_typeof(kit)='object' AND octet_length(kit::text)<=50000),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,brand)
);
ALTER TABLE public.account_kits ENABLE ROW LEVEL SECURITY;
CREATE POLICY managers ON public.account_kits USING (
 workspace_id=current_workspace() AND EXISTS (
 SELECT FROM public.memberships WHERE user_id=current_actor() AND workspace_id=current_workspace() AND role IN ('owner','admin')));
REVOKE ALL ON public.account_kits FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
 FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
  EXECUTE format('REVOKE ALL ON public.account_kits FROM %I',api_role);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON public.account_kits TO studio_app;
GRANT UPDATE(kit,revision) ON public.account_kits TO studio_app;

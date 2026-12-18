-- Only the enforceable checklist is shared with editors. Notes, learning history
-- and approved sources remain in the existing manager-only store.
CREATE TABLE public.writing_rules (
  workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
  brand text NOT NULL CHECK(length(brand) BETWEEN 1 AND 64),
  rules jsonb NOT NULL CHECK(jsonb_typeof(rules)='object' AND octet_length(rules::text)<=24000),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  PRIMARY KEY(workspace_id,brand)
);
CREATE TABLE public.draft_checks (
  workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
  request_id uuid NOT NULL, brand text NOT NULL CHECK(length(brand) BETWEEN 1 AND 64),
  kind text NOT NULL CHECK(kind IN ('reel','carousel')),
  revision int NOT NULL CHECK(revision>=0),
  result text NOT NULL CHECK(result IN ('passed','repaired','blocked')),
  reason text NOT NULL CHECK(reason IN ('none','rules','evidence','writing','format')),
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,request_id)
);
CREATE INDEX quality_window ON public.draft_checks(workspace_id,brand,checked_at DESC);
ALTER TABLE public.writing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draft_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY team_read ON public.writing_rules FOR SELECT USING (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
CREATE POLICY managers ON public.writing_rules FOR ALL USING (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
CREATE POLICY record_check ON public.draft_checks FOR INSERT WITH CHECK (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
CREATE POLICY managers ON public.draft_checks FOR SELECT USING (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
REVOKE ALL ON public.writing_rules,public.draft_checks FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
 FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
 IF EXISTS(SELECT FROM pg_roles WHERE rolname=api_role) THEN
  EXECUTE format('REVOKE ALL ON public.writing_rules,public.draft_checks FROM %I',api_role);
 END IF;
 END LOOP;
END $$;
GRANT SELECT,INSERT ON public.writing_rules,public.draft_checks TO studio_app;
GRANT UPDATE(rules,revision) ON public.writing_rules TO studio_app;

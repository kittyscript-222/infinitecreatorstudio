CREATE TABLE public.keyword_voice_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
  offer uuid NOT NULL UNIQUE REFERENCES public.offers ON DELETE CASCADE,
  keyword text NOT NULL,
  audio bytea NOT NULL CHECK (octet_length(audio) BETWEEN 1 AND 600000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX voice_workspace ON public.keyword_voice_notes(workspace_id);
ALTER TABLE public.keyword_voice_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.keyword_voice_notes FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON public.keyword_voice_notes FROM %I',r);
    END IF;
  END LOOP;
END $$;
GRANT SELECT,INSERT,DELETE ON public.keyword_voice_notes TO studio_app;
CREATE POLICY manage_voice ON public.keyword_voice_notes USING (
 workspace_id=current_workspace() AND EXISTS (
 SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin'))
) WITH CHECK (
 workspace_id=current_workspace() AND EXISTS (
 SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin'))
 AND EXISTS (SELECT FROM public.offers WHERE id=offer AND workspace_id=current_workspace() AND NOT archived)
);

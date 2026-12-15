-- Reports stay private. Board entries contain only text entered by an owner.
CREATE TABLE public.studio_reports (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES public.workspaces ON DELETE CASCADE,
 author uuid NOT NULL REFERENCES public.users ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('Bug','Feature','Feedback','Rating')),
 area text NOT NULL CHECK(length(area) BETWEEN 1 AND 60),
 detail text NOT NULL CHECK(length(detail)<=3000),
 rating smallint CHECK(rating IN (-1,1)), reason text CHECK(length(reason)<=60),
 diagnostics jsonb CHECK(octet_length(diagnostics::text)<4096),
 attachment bytea CHECK(octet_length(attachment)<=600000), mime text,
 notify boolean NOT NULL DEFAULT false, learn boolean NOT NULL DEFAULT false,
 severity int NOT NULL DEFAULT 1 CHECK(severity BETWEEN 0 AND 3),
 state text NOT NULL DEFAULT 'New' CHECK(state IN ('New','Reviewing','Planned','In progress','Resolved','Closed')),
 reply text NOT NULL DEFAULT '' CHECK(length(reply)<=800),
 revision int NOT NULL DEFAULT 1, created timestamptz NOT NULL DEFAULT now(),
 updated timestamptz NOT NULL DEFAULT now(), resolved timestamptz
);
CREATE INDEX reports_mine ON public.studio_reports(workspace_id,author,updated DESC);
CREATE INDEX reports_triage ON public.studio_reports(state,severity DESC,updated DESC);
CREATE TABLE public.studio_board (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL UNIQUE CHECK(length(title) BETWEEN 3 AND 120),
 detail text NOT NULL CHECK(length(detail)<=800), stage text NOT NULL CHECK(stage IN ('Voting','Planned','In progress','Shipped')),
 updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.studio_votes (
 item uuid NOT NULL REFERENCES public.studio_board ON DELETE CASCADE,
 voter uuid NOT NULL REFERENCES public.users ON DELETE CASCADE,
 PRIMARY KEY(item,voter)
);
ALTER TABLE public.studio_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_board ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal ON public.studio_reports FOR SELECT USING(author=current_actor() AND workspace_id=current_workspace());
CREATE POLICY submit ON public.studio_reports FOR INSERT WITH CHECK(author=current_actor() AND workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE user_id=current_actor() AND workspace_id=current_workspace()));
CREATE POLICY withdraw ON public.studio_reports FOR DELETE USING(author=current_actor() AND workspace_id=current_workspace());
CREATE POLICY support ON public.studio_reports FOR SELECT USING(EXISTS(SELECT FROM public.users WHERE id=current_actor() AND is_platform_admin AND NOT disabled AND email_verified IS NOT NULL));
CREATE POLICY triage ON public.studio_reports FOR UPDATE USING(EXISTS(SELECT FROM public.users WHERE id=current_actor() AND is_platform_admin AND NOT disabled AND email_verified IS NOT NULL));
CREATE POLICY board_read ON public.studio_board FOR SELECT USING(current_actor() IS NOT NULL);
CREATE POLICY curate ON public.studio_board FOR ALL USING(EXISTS(SELECT FROM public.users WHERE id=current_actor() AND is_platform_admin AND NOT disabled AND email_verified IS NOT NULL));
CREATE POLICY vote ON public.studio_votes FOR ALL USING(voter=current_actor()) WITH CHECK(voter=current_actor());
CREATE FUNCTION public.studio_vote_counts() RETURNS TABLE(item uuid,total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT item,count(*) FROM public.studio_votes GROUP BY item
$$;
REVOKE ALL ON public.studio_reports, public.studio_board, public.studio_votes FROM PUBLIC,studio_app;
REVOKE ALL ON FUNCTION public.studio_vote_counts() FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
 EXECUTE format('REVOKE ALL ON public.studio_reports,public.studio_board,public.studio_votes FROM %I',r);
 EXECUTE format('REVOKE ALL ON FUNCTION public.studio_vote_counts() FROM %I',r);
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.studio_vote_counts() TO studio_app;
GRANT SELECT,DELETE ON public.studio_reports TO studio_app;
GRANT INSERT(id,workspace_id,author,kind,area,detail,rating,reason,diagnostics,attachment,mime,notify,learn,severity) ON public.studio_reports TO studio_app;
GRANT UPDATE(state,reply,severity,revision,updated,resolved) ON public.studio_reports TO studio_app;
GRANT SELECT,INSERT,DELETE ON public.studio_votes, public.studio_board TO studio_app;
GRANT UPDATE(title,detail,stage,updated) ON public.studio_board TO studio_app;
INSERT INTO public.studio_board(title,detail,stage) VALUES
('Natural edits for reels','Quick cut now keeps short pauses and uses phrase captions. Open Style to change the look.','Shipped'),
('Trim and review Reel picks','Preview individual selections and choose which clips to render in HD.','Shipped');

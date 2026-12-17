CREATE TABLE public.login_credentials (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  password_hash text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.login_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.login_credentials FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON public.login_credentials FROM %I',r);
    END IF;
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON public.login_credentials TO studio_app;
CREATE POLICY studio_login ON public.login_credentials TO studio_app USING (true) WITH CHECK (true);

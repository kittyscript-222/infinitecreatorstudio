-- Only the database operator can read or process these requests. An address
-- supplied by a visitor does not prove ownership of any Studio data.
CREATE TABLE public.studio_privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email=lower(email)),
  purpose text NOT NULL CHECK (purpose IN ('access','correct','delete','waitlist','question')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email,purpose)
);
ALTER TABLE public.studio_privacy_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY operator_only ON public.studio_privacy_requests
  AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE ALL ON public.studio_privacy_requests FROM PUBLIC, studio_app;
CREATE FUNCTION public.submit_studio_privacy_request(address text, subject text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  INSERT INTO public.studio_privacy_requests(email,purpose)
  VALUES(lower(address),subject) ON CONFLICT (email,purpose) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.submit_studio_privacy_request(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_studio_privacy_request(text,text) TO studio_app;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
    EXECUTE format('REVOKE ALL ON public.studio_privacy_requests FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION public.submit_studio_privacy_request(text,text) FROM %I',api_role);
  END LOOP;
END $$;

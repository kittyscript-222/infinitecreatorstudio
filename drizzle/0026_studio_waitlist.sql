CREATE TABLE public.studio_waitlist (
  email text PRIMARY KEY CHECK (length(email) BETWEEN 3 AND 254),
  phone text CHECK (length(phone) BETWEEN 7 AND 30),
  joined_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.studio_waitlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_waitlist FROM PUBLIC, studio_app;
CREATE FUNCTION public.join_studio_waitlist(address text, contact text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  INSERT INTO public.studio_waitlist(email,phone) VALUES(lower(address),contact)
  ON CONFLICT (email) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.join_studio_waitlist(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_studio_waitlist(text,text) TO studio_app;

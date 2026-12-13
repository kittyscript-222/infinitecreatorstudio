CREATE POLICY waitlist_no_direct_access ON public.studio_waitlist
  AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);

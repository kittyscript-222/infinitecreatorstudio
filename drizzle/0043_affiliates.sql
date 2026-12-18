-- Keep historical commissions intact. Each new invoice earns 20% in minor units.
ALTER TABLE public.partners
 ALTER COLUMN rate SET DEFAULT 20,
 ADD COLUMN contact text UNIQUE CHECK (contact=lower(contact) AND length(contact) BETWEEN 3 AND 254),
 ADD COLUMN decision text NOT NULL DEFAULT 'approved' CHECK(decision IN ('pending','approved','declined')),
 ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
 ADD CONSTRAINT approved_links CHECK(NOT active OR decision='approved');
UPDATE public.partners SET rate=20 WHERE rate<>20;
ALTER TABLE public.partners ADD CONSTRAINT fixed_rate CHECK(rate=20);
ALTER TABLE public.sales
 ADD COLUMN refunded integer NOT NULL DEFAULT 0 CHECK(refunded>=0 AND refunded<=greatest(amount,0)),
 ADD COLUMN disputed boolean NOT NULL DEFAULT false,
 ADD COLUMN checked_at timestamptz,
 ADD COLUMN settled_at timestamptz,
 ADD COLUMN settlement_ref text CHECK(length(settlement_ref) BETWEEN 3 AND 100),
 ADD COLUMN paid_amount integer NOT NULL DEFAULT 0 CHECK(paid_amount>=0);
UPDATE public.sales SET paid_amount=commission WHERE status='paid';
CREATE INDEX partner_ledger ON public.sales(affiliate,created_at DESC,id) WHERE kind<>'store';
CREATE INDEX partner_review ON public.partners(decision,created_at DESC);
-- Only operators may change a sale once Stripe has recorded it.
DROP POLICY managed ON public.sales;
CREATE POLICY record_sale ON public.sales FOR INSERT WITH CHECK (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
CREATE POLICY read_sale ON public.sales FOR SELECT USING (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM public.memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
REVOKE DELETE,UPDATE ON public.sales FROM studio_app;
GRANT UPDATE(status,commission,refunded,disputed,checked_at,settled_at,settlement_ref,paid_amount) ON public.sales TO studio_app;

CREATE OR REPLACE FUNCTION public.calculate_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 NEW.status='none'; NEW.commission=0;
 IF NEW.kind='store' OR NEW.amount<=0 OR NOT EXISTS(
    SELECT FROM public.partners p WHERE p.code=NEW.affiliate AND p.active
      AND p.contact IS DISTINCT FROM lower(nullif(current_setting('app.invoice_email',true),''))
      AND NOT EXISTS(SELECT FROM public.memberships m JOIN public.users u ON u.id=m.user_id
        WHERE m.workspace_id=NEW.workspace_id AND m.role='owner' AND lower(u.email)=p.contact)
 ) THEN NEW.affiliate=NULL;
 ELSE
  NEW.commission=round(NEW.amount::numeric/5);
  IF NEW.commission>0 THEN NEW.status='pending'; END IF;
 END IF;
 RETURN NEW;
END $$;

-- Applicants cannot activate a code or read other affiliates or their buyers.
CREATE FUNCTION public.apply_partner(ref text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO public.partners(code,contact,active,decision)
 SELECT ref,lower(u.email),false,'pending' FROM public.users u
 WHERE u.id=current_actor() AND NOT u.disabled AND u.email_verified IS NOT NULL
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;
CREATE FUNCTION public.my_partner() RETURNS TABLE(
 code text,active boolean,decision text,clicks bigint,currency text,orders bigint,owed bigint,paid bigint
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.code,p.active,p.decision,
   (SELECT count(*) FROM public.partner_clicks c WHERE c.code=p.code AND c.created_at>=now()-interval '30 days'),
   s.currency,count(s.id) FILTER(WHERE s.amount>s.refunded),coalesce(sum(s.commission) FILTER(WHERE s.status='pending' AND NOT s.disputed),0),
   coalesce(sum(s.paid_amount),0)
 FROM public.partners p JOIN public.users u ON p.contact=lower(u.email)
 LEFT JOIN public.sales s ON s.affiliate=p.code AND s.kind<>'store' AND s.status<>'void'
 WHERE u.id=current_actor() AND NOT u.disabled AND u.email_verified IS NOT NULL
 GROUP BY p.code,s.currency
$$;
REVOKE ALL ON FUNCTION public.apply_partner(text), public.my_partner() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
 FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
 IF EXISTS(SELECT FROM pg_roles WHERE rolname=api_role) THEN
  EXECUTE format('REVOKE ALL ON FUNCTION public.apply_partner(text),public.my_partner(),public.calculate_commission(),public.track_partner(text,text),public.active_partner(uuid) FROM %I',api_role);
  EXECUTE format('REVOKE ALL ON public.sales,public.partners,public.partner_clicks FROM %I',api_role);
 END IF;
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.apply_partner(text),public.my_partner() TO studio_app;

CREATE TABLE partners(code text PRIMARY KEY CHECK(code ~ '^[a-z0-9-]{3,40}$'), active boolean NOT NULL DEFAULT true,rate int NOT NULL DEFAULT 40 CHECK(rate BETWEEN 0 AND 100));
CREATE TABLE partner_clicks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL REFERENCES partners ON DELETE CASCADE, visitor text NOT NULL, day date NOT NULL DEFAULT current_date, created_at timestamptz DEFAULT now(), UNIQUE(code,visitor,day));
ALTER TABLE partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_clicks ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON partners TO studio_app;
GRANT SELECT ON partner_clicks TO studio_app;
CREATE FUNCTION is_operator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT FROM users WHERE id=current_actor() AND is_platform_admin AND NOT disabled) $$;
CREATE POLICY operators ON partners USING(is_operator());
CREATE POLICY operators ON partner_clicks USING(is_operator());
CREATE POLICY operators ON sales FOR SELECT USING(is_operator());
CREATE POLICY settlements ON sales FOR UPDATE USING(is_operator());
CREATE INDEX latest_sales ON sales(created_at DESC);
CREATE INDEX partner_sales ON sales(affiliate);
CREATE FUNCTION track_partner(ref text, fingerprint text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result uuid;
BEGIN
 IF fingerprint !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 INSERT INTO partner_clicks(code,visitor) SELECT code,fingerprint FROM partners WHERE code=ref AND active
 ON CONFLICT(code,visitor,day) DO UPDATE SET visitor=EXCLUDED.visitor RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION active_partner(ticket uuid) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p.code FROM partners p JOIN partner_clicks c USING(code) WHERE p.active AND c.id=ticket AND c.created_at>now()-interval '30 days'
$$;
CREATE FUNCTION calculate_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE pct integer;
BEGIN
 SELECT rate INTO pct FROM partners WHERE code=NEW.affiliate AND active;
 IF pct IS NULL THEN NEW.affiliate=NULL;
 ELSIF NEW.kind<>'store' AND NEW.amount>0 THEN
 NEW.commission=round(NEW.amount::numeric*pct/100);
 IF NEW.commission>0 THEN NEW.status='pending'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sale_value BEFORE INSERT ON sales FOR EACH ROW EXECUTE FUNCTION calculate_commission();
REVOKE ALL ON FUNCTION track_partner,active_partner,calculate_commission FROM PUBLIC;
GRANT EXECUTE ON FUNCTION track_partner,active_partner TO studio_app;

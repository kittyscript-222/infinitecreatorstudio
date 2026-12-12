ALTER TABLE "post_results" ADD COLUMN "source_connection" uuid;
--> statement-breakpoint
CREATE INDEX result_source ON post_results(source_connection) WHERE source_connection IS NOT NULL;
CREATE FUNCTION cleanup_instagram() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 DELETE FROM public.post_results WHERE workspace_id=OLD.workspace_id AND source_connection=OLD.id;
 DELETE FROM public.inbox_leads WHERE workspace_id=OLD.workspace_id AND connection=OLD.id::text;
 DELETE FROM public.instagram_releases WHERE workspace_id=OLD.workspace_id AND connection=OLD.id;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION cleanup_instagram FROM PUBLIC;
CREATE TRIGGER cleanup_connection AFTER DELETE ON instagram_accounts FOR EACH ROW EXECUTE FUNCTION cleanup_instagram();
--> statement-breakpoint
CREATE TABLE deletion_receipts (receipt text PRIMARY KEY, completed_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON deletion_receipts FROM PUBLIC,studio_app;
CREATE FUNCTION erase_instagram(subject text, issued timestamptz, proof text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF subject !~ '^[0-9]{1,40}$' OR proof !~ '^[a-f0-9]{64}$' OR issued > now()+interval '5 minutes' OR issued < now()-interval '7 days' THEN RAISE EXCEPTION 'Invalid request'; END IF;
 INSERT INTO public.deletion_receipts(receipt) VALUES(proof) ON CONFLICT DO NOTHING;
 IF FOUND THEN
 DELETE FROM public.instagram_accounts WHERE account=subject AND created_at < issued+interval '1 second';
 END IF;
END $$;
REVOKE ALL ON FUNCTION erase_instagram FROM PUBLIC;
GRANT EXECUTE ON FUNCTION erase_instagram TO studio_app;
CREATE FUNCTION deletion_complete(proof text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public.deletion_receipts WHERE receipt=proof)
$$;
REVOKE ALL ON FUNCTION deletion_complete FROM PUBLIC;
GRANT EXECUTE ON FUNCTION deletion_complete TO studio_app;

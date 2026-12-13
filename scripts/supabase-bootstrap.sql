-- Run ONCE as postgres in a new dedicated project, with the Data API disabled.
-- Apply migrations as the same user. Set the login password via psql afterwards.
BEGIN;
DO $$
BEGIN
  IF current_user <> 'postgres' OR
     (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')) <> 3 OR
     EXISTS (SELECT FROM pg_roles WHERE rolname = 'studio_app') OR
     EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace
             AND relkind IN ('r','p','v','m','f','S')) OR
     to_regnamespace('drizzle') IS NOT NULL THEN
    RAISE EXCEPTION 'Expected a fresh dedicated Supabase project and postgres owner';
  END IF;
END $$;

CREATE ROLE studio_app LOGIN NOCREATEDB NOCREATEROLE NOREPLICATION;
REVOKE ALL ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO studio_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')
             AND has_schema_privilege(oid,'public','USAGE,CREATE')) OR
     has_schema_privilege('studio_app','public','CREATE') THEN
    RAISE EXCEPTION 'Unexpected inherited schema permissions';
  END IF;
END $$;
COMMIT;

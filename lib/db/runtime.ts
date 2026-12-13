import { pool } from "./scoped";
export async function databaseAccess() {
  const {
    rows: [access],
  } = await pool.query(`select
 current_user='studio_app' and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb
 and not has_schema_privilege(current_user,'public','CREATE')
 and (select count(*)=7 from pg_class where relnamespace='public'::regnamespace
 and relname in ('inbox_messages','instagram_accounts','storefront_domains','shops','campaigns','content_pieces','brand_profiles') and relrowsecurity and relowner<>r.oid) as restricted,
 (select count(*)=1 from users where is_platform_admin and email_verified is not null and not disabled) as owner,
 exists(select from information_schema.columns where table_schema='public' and table_name='inbox_rules' and column_name='acknowledge') and to_regclass('public.worker_schedule') is not null and to_regclass('public.early_feedback') is not null and to_regprocedure('public.reserve_request(text,integer,integer)') is not null as migrated
 from pg_roles r where rolname=current_user`);
  return access;
}

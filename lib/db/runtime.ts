import { pool } from "./scoped";
export async function databaseAccess() {
  const {
    rows: [access],
  } = await pool.query(`select
 current_user='studio_app' and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb
 and not has_schema_privilege(current_user,'public','CREATE')
 and not exists (select from pg_roles where rolname in ('anon','authenticated','service_role') and has_schema_privilege(oid,'public','USAGE,CREATE'))
 and not rolreplication and not exists(select from pg_auth_members where member=r.oid)
 and not exists (
   select from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','p')
   and (c.relname not in ('accounts','sessions','verification_tokens','users','audit_log','deletion_receipts','worker_schedule','early_feedback','request_buckets')
     or exists(select from pg_attribute where attrelid=c.oid and attname='workspace_id' and not attisdropped))
   and (not c.relrowsecurity or c.relowner=r.oid or not exists(select from pg_policy where polrelid=c.oid))
 )
 and (select count(*)=7 from pg_class where relnamespace='public'::regnamespace
 and relname in ('inbox_messages','instagram_accounts','storefront_domains','shops','campaigns','content_pieces','brand_profiles')) as restricted,
 (select count(*)=1 from users where is_platform_admin and email_verified is not null and not disabled) as owner,
 exists(select from information_schema.columns where table_schema='public' and table_name='inbox_rules' and column_name='acknowledge') and to_regclass('public.worker_schedule') is not null and to_regclass('public.early_feedback') is not null and to_regprocedure('public.reserve_request(text,integer,integer)') is not null
 and coalesce(has_function_privilege(current_user,to_regprocedure('public.join_studio_waitlist(text,text)'),'EXECUTE'), false)
 and not coalesce(has_table_privilege(current_user,to_regclass('public.studio_waitlist'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'), true)
 and not exists (select from pg_roles where rolname in ('anon','authenticated','service_role')
   and (has_function_privilege(oid,to_regprocedure('public.join_studio_waitlist(text,text)'),'EXECUTE')
   or has_table_privilege(oid,to_regclass('public.studio_waitlist'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))) as migrated
 from pg_roles r where rolname=current_user`);
  return access;
}

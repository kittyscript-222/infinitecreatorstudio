// Check the same restricted role at build time and on each readiness probe.
// Owner provisioning is independent of serving the public editor.
export const permissionsQuery = `select
 current_user='studio_app' and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb
 and not has_schema_privilege(current_user,'public','CREATE')
 and has_table_privilege(current_user,'public.users','SELECT')
 and has_table_privilege(current_user,'public.sessions','INSERT')
 and has_table_privilege(current_user,'public.workspaces','SELECT')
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
 and not exists (
   select from (values (to_regprocedure('public.partner_statement()')), (to_regprocedure('public.my_partner()')), (to_regprocedure('public.apply_partner(text)'))) as affiliate(proc)
   cross join pg_roles consumer where consumer.rolname in (current_user,'anon','authenticated','service_role')
   and (proc is null or has_function_privilege(consumer.oid,proc,'EXECUTE') is distinct from (consumer.oid=r.oid))
 )
 and exists(select from information_schema.columns where table_schema='public' and table_name='sales' and column_name='settlement_ref')
 and to_regclass('public.customer_profiles') is not null
 and has_table_privilege(current_user,to_regclass('public.customer_profiles'),'SELECT')
 and exists(select from information_schema.columns where table_schema='public' and table_name='offers' and column_name='avatar_id')
 and exists(select from information_schema.columns where table_schema='public' and table_name='instagram_accounts' and column_name='insights_at')
 and exists(select from information_schema.columns where table_schema='public' and table_name='instagram_accounts' and column_name='unranked')
 and exists(select from information_schema.columns where table_schema='public' and table_name='post_results' and column_name='permalink')
 and has_column_privilege(current_user,to_regclass('public.instagram_accounts'),'insights_issue','UPDATE')
 and has_column_privilege(current_user,to_regclass('public.post_results'),'permalink','UPDATE')
 and has_column_privilege(current_user,to_regclass('public.post_results'),'supplemented','UPDATE')
 and has_column_privilege(current_user,to_regclass('public.post_results'),'history','SELECT')
 and to_regclass('public.account_kits') is not null
 and has_table_privilege(current_user,to_regclass('public.account_kits'),'SELECT')
 and has_table_privilege(current_user,to_regclass('public.account_kits'),'INSERT')
 and has_column_privilege(current_user,to_regclass('public.account_kits'),'kit','UPDATE')
 and has_column_privilege(current_user,to_regclass('public.account_kits'),'revision','UPDATE')
 and to_regclass('public.studio_reports') is not null
 and has_column_privilege(current_user,to_regclass('public.studio_reports'),'detail','INSERT')
 and to_regprocedure('public.studio_vote_counts()') is not null
 and has_function_privilege(current_user,to_regprocedure('public.studio_vote_counts()'),'EXECUTE')
 and exists(select from pg_class c where c.oid=to_regclass('public.login_credentials')
   and c.relrowsecurity and c.relowner<>r.oid
   and has_table_privilege(current_user,c.oid,'SELECT')
   and has_table_privilege(current_user,c.oid,'INSERT')
   and has_table_privilege(current_user,c.oid,'UPDATE'))
 and exists(select from pg_class c where c.oid=to_regclass('public.email_plans')
   and c.relrowsecurity and c.relowner<>r.oid
   and has_table_privilege(current_user,c.oid,'SELECT')
   and has_table_privilege(current_user,c.oid,'INSERT')
   and has_table_privilege(current_user,c.oid,'DELETE')
   and has_table_privilege(current_user,c.oid,'UPDATE')
   and not has_table_privilege(current_user,c.oid,'TRUNCATE,TRIGGER,REFERENCES')
   and not exists(select from pg_roles consumer where consumer.rolname in ('anon','authenticated','service_role')
     and (has_table_privilege(consumer.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
       or has_any_column_privilege(consumer.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))))
 and exists(select from pg_class c where c.oid=to_regclass('public.keyword_voice_notes')
   and c.relrowsecurity and c.relowner<>r.oid
   and has_table_privilege(current_user,c.oid,'SELECT')
   and has_table_privilege(current_user,c.oid,'INSERT')
   and has_table_privilege(current_user,c.oid,'DELETE')
   and not has_any_column_privilege(current_user,c.oid,'UPDATE')
   and not has_table_privilege(current_user,c.oid,'TRUNCATE,TRIGGER,REFERENCES')
   and not exists(select from pg_roles consumer where consumer.rolname in ('anon','authenticated','service_role')
     and (has_table_privilege(consumer.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
       or has_any_column_privilege(consumer.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))))
 and not exists (
   select from (values
     (to_regclass('public.studio_waitlist'),to_regprocedure('public.join_studio_waitlist(text,text)')),
     (to_regclass('public.studio_privacy_requests'),to_regprocedure('public.submit_studio_privacy_request(text,text)'))
   ) as intake(records,submit)
   cross join pg_roles consumer
   where consumer.rolname in (current_user,'anon','authenticated','service_role') and (
     records is null or submit is null
     or has_function_privilege(consumer.oid,submit,'EXECUTE') is distinct from (consumer.oid=r.oid)
     or has_table_privilege(consumer.oid,records,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     or has_any_column_privilege(consumer.oid,records,'SELECT,INSERT,UPDATE,REFERENCES')
   )
 ) as migrated
 from pg_roles r where rolname=current_user`;

import { sql } from "drizzle-orm";
// Subscriber s, campaign c. Apply both when taking the snapshot and immediately before delivery.
export const eligible = sql`s.status='Subscribed' and s.consent is not null
and (coalesce(c.settings->>'tag','')='' or c.settings->>'tag'=any(s.labels))
and (coalesce(c.settings->>'exclude','')='' or not (c.settings->>'exclude'=any(s.labels)))
and case coalesce(c.settings->>'segment','Everyone') when 'Everyone' then true
 when 'Customers' then exists(select from purchases o where o.workspace_id=s.workspace_id and o.email=s.email and o.paid_at is not null and o.revoked_at is null)
 when 'Prospects' then not exists(select from purchases o where o.workspace_id=s.workspace_id and o.email=s.email and o.paid_at is not null)
 else false end`;

// Bind approval to the exact sorted recipient IDs and addresses without exposing
// the addresses to the review form. Never approve an oversized snapshot.
export const reviewAudience = sql`select count(*)::int eligible,
case when count(*) between 1 and 5000 then
encode(sha256(convert_to(string_agg(s.id::text || ':' || s.email,chr(10) order by s.id),'UTF8')),'hex')
else '' end fingerprint from subscribers s where s.workspace_id=c.workspace_id and ${eligible}`;

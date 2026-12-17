import { sql } from "drizzle-orm";
// Subscriber s, campaign c. Apply both when taking the snapshot and immediately before delivery.
export const eligible = sql`s.status='Subscribed' and s.consent is not null
and (coalesce(c.settings->>'tag','')='' or c.settings->>'tag'=any(s.labels))
and (coalesce(c.settings->>'exclude','')='' or not (c.settings->>'exclude'=any(s.labels)))
and case coalesce(c.settings->>'segment','Everyone') when 'Everyone' then true
 when 'Customers' then exists(select from purchases o where o.workspace_id=s.workspace_id and o.email=s.email and o.paid_at is not null and o.revoked_at is null)
 when 'Prospects' then not exists(select from purchases o where o.workspace_id=s.workspace_id and o.email=s.email and o.paid_at is not null)
 else false end`;

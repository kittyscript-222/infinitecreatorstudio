CREATE TABLE shops(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 handle text UNIQUE NOT NULL CHECK(handle ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
 name text NOT NULL, headline text NOT NULL, bio text NOT NULL,
 theme text NOT NULL, published boolean NOT NULL DEFAULT false,
 optin boolean NOT NULL DEFAULT false, welcome text[] NOT NULL DEFAULT '{}',
 account text UNIQUE, ready boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1
);
CREATE TABLE product_files(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 offer_id uuid NOT NULL, filename text NOT NULL, bytes bytea NOT NULL CHECK(octet_length(bytes) BETWEEN 1 AND 750000),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,id)
);
CREATE UNIQUE INDEX active_file ON product_files(workspace_id,offer_id) WHERE active;
CREATE TABLE purchases(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 file_id uuid NOT NULL, label text NOT NULL, account text NOT NULL, amount integer NOT NULL CHECK(amount>0), currency text NOT NULL,
 session text UNIQUE, payment text UNIQUE, email text, created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz,
 revoked_at timestamptz, downloaded_at timestamptz, token_hash text UNIQUE, expires timestamptz,
 FOREIGN KEY(workspace_id,file_id) REFERENCES product_files(workspace_id,id)
);
CREATE INDEX recent_orders ON purchases(workspace_id,created_at DESC);
CREATE INDEX customer_orders ON purchases(workspace_id,email) WHERE paid_at IS NOT NULL;
CREATE TABLE mail_jobs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 kind text NOT NULL, target uuid NOT NULL, email text NOT NULL, due timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'queued', attempts int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,kind,target)
);
CREATE INDEX mail_due ON mail_jobs(due) WHERE state='queued';
CREATE TABLE signups(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace_id,email)
);
CREATE INDEX signup_limit ON signups(workspace_id,created_at);
CREATE TABLE accounts_billing(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 customer text UNIQUE, subscription text UNIQUE, plan text, status text NOT NULL DEFAULT 'inactive', valid_until timestamptz,
 checkout_until timestamptz, updated bigint DEFAULT 0 NOT NULL
);
CREATE TABLE stripe_events(
 event text PRIMARY KEY,workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sales(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 object_id text UNIQUE NOT NULL, amount integer NOT NULL, currency text NOT NULL, kind text NOT NULL,
 affiliate text, commission int NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'none', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_workspace ON sales(workspace_id,created_at DESC);
DO $$
DECLARE tbl text;
BEGIN
FOREACH tbl IN ARRAY ARRAY['shops','product_files','purchases','mail_jobs','signups','accounts_billing','stripe_events','sales'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO studio_app',tbl);
 EXECUTE format('CREATE POLICY managed ON %I USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN (''owner'',''admin'')))',tbl);
END LOOP;
END $$;
CREATE POLICY plan_read ON accounts_billing FOR SELECT USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor()));
--> statement-breakpoint
CREATE FUNCTION shop_actor(mode text, lookup text) RETURNS TABLE(workspace uuid, actor uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT w.id,w.created_by FROM workspaces w JOIN users u ON u.id=w.created_by LEFT JOIN shops s ON s.workspace_id=w.id
 WHERE NOT u.disabled AND ((mode='public' AND s.published AND s.handle=lookup)
 OR (mode='account' AND s.account=lookup)
 OR (mode='internal' AND w.id=CASE WHEN mode='internal' THEN lookup::uuid END)
 OR (mode='token' AND EXISTS(SELECT FROM purchases p WHERE p.workspace_id=w.id AND p.token_hash=lookup))
 OR (mode='customer' AND EXISTS(SELECT FROM accounts_billing b WHERE b.workspace_id=w.id AND b.customer=lookup))) LIMIT 1
$$;
REVOKE ALL ON FUNCTION shop_actor FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shop_actor TO studio_app;
CREATE FUNCTION mail_due_work() RETURNS TABLE(workspace uuid, actor uuid,job uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT w.id,w.created_by,m.id FROM mail_jobs m JOIN workspaces w ON m.workspace_id=w.id JOIN users u ON u.id=w.created_by
 WHERE NOT u.disabled AND m.state='queued' AND m.due<=now() ORDER BY m.due LIMIT 100
$$;
REVOKE ALL ON FUNCTION mail_due_work FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mail_due_work TO studio_app;

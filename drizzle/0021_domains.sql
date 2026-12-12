CREATE TABLE storefront_domains(
 workspace_id uuid PRIMARY KEY REFERENCES shops ON DELETE CASCADE,
 hostname text NOT NULL CHECK(length(hostname)<=245),
 challenge text NOT NULL DEFAULT gen_random_uuid()::text,
 checked_at timestamptz, verified_until timestamptz, target text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX connected_store ON storefront_domains(hostname) WHERE verified_until IS NOT NULL;
ALTER TABLE storefront_domains ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON storefront_domains USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role='owner'));
GRANT SELECT,INSERT,UPDATE,DELETE ON storefront_domains TO studio_app;
CREATE FUNCTION domain_store(h text, dest text) RETURNS TABLE(workspace uuid,actor uuid,handle text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT w.id,w.created_by,s.handle FROM storefront_domains d JOIN shops s USING(workspace_id)
 JOIN workspaces w ON w.id=d.workspace_id JOIN users u ON u.id=w.created_by
 WHERE NOT u.disabled AND s.published AND d.hostname=h AND d.target=dest AND d.verified_until>now()
$$;
CREATE FUNCTION due_domains() RETURNS TABLE(workspace uuid,actor uuid)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 UPDATE storefront_domains SET verified_until=null WHERE verified_until<=now();
 RETURN QUERY SELECT w.id,w.created_by FROM storefront_domains d JOIN workspaces w ON w.id=d.workspace_id JOIN users u ON u.id=w.created_by
 WHERE NOT u.disabled AND (d.checked_at IS NULL OR d.checked_at<now()-interval '23 hours')
 AND (d.verified_until IS NOT NULL OR d.created_at>now()-interval '14 days')
 ORDER BY d.checked_at NULLS FIRST LIMIT 100;
END $$;
REVOKE ALL ON FUNCTION domain_store,due_domains FROM PUBLIC;
GRANT EXECUTE ON FUNCTION domain_store,due_domains TO studio_app;

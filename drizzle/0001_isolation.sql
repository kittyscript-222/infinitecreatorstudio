ALTER TABLE users ADD CONSTRAINT normalized CHECK (email = lower(trim(email)));
GRANT SELECT, INSERT, UPDATE, DELETE ON accounts, sessions, verification_tokens TO studio_app;
GRANT SELECT, INSERT (email,name,avatar_url,email_verified), UPDATE(name,avatar_url,email_verified,last_seen_at,updated_at,disabled) ON users TO studio_app;
GRANT SELECT, INSERT ON workspaces, memberships, invites TO studio_app;
GRANT UPDATE(accepted_at,updated_at) ON invites TO studio_app;
GRANT INSERT ON audit_log TO studio_app;

CREATE FUNCTION current_actor() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id',true),'')::uuid $$;
CREATE FUNCTION current_workspace() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.workspace_id',true),'')::uuid $$;

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
CREATE POLICY self ON memberships FOR SELECT USING(user_id=current_actor());
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY accessible ON workspaces FOR SELECT USING(created_by=current_actor() OR EXISTS(SELECT FROM memberships m WHERE m.workspace_id=workspaces.id AND m.user_id=current_actor()));
CREATE POLICY create_own ON workspaces FOR INSERT WITH CHECK(created_by=current_actor());

ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY send_invite ON invites FOR INSERT WITH CHECK(workspace_id=current_workspace() AND role <> 'owner' AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=invites.workspace_id AND m.role IN ('admin','owner')));
CREATE POLICY accept_invite ON invites FOR SELECT USING(token_hash=current_setting('app.invite',true) AND email=(SELECT email FROM users WHERE id=current_actor()));
CREATE POLICY redeem ON invites FOR UPDATE USING(token_hash=current_setting('app.invite',true) AND accepted_at IS NULL AND expires_at>now() AND email=(SELECT email FROM users WHERE id=current_actor())) WITH CHECK(accepted_at IS NOT NULL);
CREATE POLICY join_team ON memberships FOR INSERT WITH CHECK(user_id=current_actor() AND (
 (role='owner' AND EXISTS(SELECT FROM workspaces w WHERE w.id=memberships.workspace_id AND w.created_by=current_actor()))
 OR EXISTS(SELECT FROM invites i WHERE i.workspace_id=memberships.workspace_id AND i.role=memberships.role AND i.accepted_at IS NULL AND i.expires_at>now())
));
DO $$
DECLARE tbl text;
BEGIN
FOREACH tbl IN ARRAY ARRAY['brand_profiles','voice_samples','story_bank','design_systems','background_photos'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
 EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO studio_app',tbl);
 EXECUTE format('CREATE POLICY tenant_access ON %I USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_actor()))',tbl);
END LOOP;
END $$;

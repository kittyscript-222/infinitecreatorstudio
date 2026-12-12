CREATE TABLE reel_media(
 release_id uuid PRIMARY KEY REFERENCES instagram_releases ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 media bytea NOT NULL CHECK(octet_length(media) BETWEEN 32 AND 25000000),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE reel_media ENABLE ROW LEVEL SECURITY;
CREATE INDEX reel_workspace ON reel_media(workspace_id);
GRANT SELECT,INSERT ON reel_media TO studio_app;
CREATE POLICY manage_media ON reel_media USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN ('owner','admin')));
CREATE FUNCTION remove_reel_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN DELETE FROM reel_media WHERE release_id=NEW.id;RETURN NEW;END $$;
REVOKE ALL ON FUNCTION remove_reel_media FROM PUBLIC;
CREATE TRIGGER expire_media AFTER UPDATE OF status ON instagram_releases FOR EACH ROW WHEN(NEW.status IN ('cancelled','unknown','failed','published')) EXECUTE FUNCTION remove_reel_media();

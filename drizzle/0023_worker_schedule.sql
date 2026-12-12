CREATE TABLE worker_schedule(
 task text PRIMARY KEY,
 due timestamptz NOT NULL DEFAULT now(),
 started timestamptz,
 completed timestamptz,
 lease uuid,
 expires timestamptz,
 failures integer NOT NULL DEFAULT 0,
 CHECK((lease IS NULL)=(expires IS NULL))
);
GRANT SELECT,INSERT,UPDATE ON worker_schedule TO studio_app;
CREATE INDEX mail_jobs_ref ON mail_jobs(workspace_id,email) WHERE state IN ('bounced','complained');
CREATE INDEX sent_messages_by_remote ON inbox_messages(workspace_id,remote) WHERE state='sent';

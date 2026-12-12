CREATE TABLE "inbox_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"connection" text NOT NULL,
	"sender" text NOT NULL,
	"handle" text NOT NULL,
	"stage" text DEFAULT 'New' NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"last_inbound" timestamp with time zone NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"product" uuid,
	"turns" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbox_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"lead" uuid NOT NULL,
	"event" text NOT NULL,
	"channel" text NOT NULL,
	"body" text NOT NULL,
	"remote" text NOT NULL,
	"sent" timestamp with time zone NOT NULL,
	"state" text NOT NULL,
	"actor" uuid
);
--> statement-breakpoint
CREATE TABLE "inbox_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"zone" text NOT NULL,
	"opens" integer NOT NULL,
	"closes" integer NOT NULL,
	"cap" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscribers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"consent" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "inbox_leads" ADD CONSTRAINT "inbox_leads_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_messages" ADD CONSTRAINT "inbox_messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_rules" ADD CONSTRAINT "inbox_rules_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscribers" ADD CONSTRAINT "subscribers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_leads_workspace_id_connection_sender_index" ON "inbox_leads" USING btree ("workspace_id","connection","sender");--> statement-breakpoint
CREATE INDEX "inbox_leads_workspace_id_last_inbound_index" ON "inbox_leads" USING btree ("workspace_id","last_inbound");--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_leads_workspace_id_id_index" ON "inbox_leads" USING btree ("workspace_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_messages_workspace_id_event_index" ON "inbox_messages" USING btree ("workspace_id","event");--> statement-breakpoint
CREATE INDEX "inbox_messages_workspace_id_lead_sent_index" ON "inbox_messages" USING btree ("workspace_id","lead","sent");--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_rules_workspace_id_index" ON "inbox_rules" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscribers_workspace_id_email_index" ON "subscribers" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE INDEX "subscribers_workspace_id_created_at_index" ON "subscribers" USING btree ("workspace_id","created_at");
--> statement-breakpoint
ALTER TABLE inbox_messages ADD CONSTRAINT lead_in_workspace FOREIGN KEY(workspace_id,lead) REFERENCES inbox_leads(workspace_id,id) ON DELETE CASCADE;
ALTER TABLE inbox_rules ADD CONSTRAINT valid_limits CHECK(opens BETWEEN 0 AND 23 AND closes BETWEEN 1 AND 24 AND opens<closes AND cap BETWEEN 1 AND 10);
ALTER TABLE inbox_leads ADD CONSTRAINT valid_stage CHECK(stage IN ('New','Qualifying','Qualified','Link sent','Booked','Won','Closed','Handoff'));
ALTER TABLE subscribers ADD CONSTRAINT opt_in CHECK(status IN ('Subscribed','Unsubscribed') AND (status<>'Subscribed' OR consent IS NOT NULL));
DO $$
DECLARE tbl text;
BEGIN
FOREACH tbl IN ARRAY ARRAY['inbox_rules','inbox_leads','inbox_messages','subscribers'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
 EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO studio_app',tbl);
 EXECUTE format('CREATE POLICY managed ON %I USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships WHERE workspace_id=current_workspace() AND user_id=current_actor() AND role IN (''owner'',''admin'')))',tbl);
END LOOP;
END $$;

-- A signed webhook can append an inbound message for an existing connection.
-- It cannot supply a tenant ID, read conversation data or query the token vault.
CREATE FUNCTION append_inbound(account_id text,person text,display_name text,delivery text,kind text,content text,remote_id text,received timestamptz,stop_requested boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE w uuid; thread uuid; connection_id uuid;
BEGIN
 SELECT i.workspace_id,i.id INTO w,connection_id FROM public.instagram_accounts i
 JOIN public.workspaces s ON s.id=i.workspace_id JOIN public.users u ON u.id=s.created_by
 WHERE i.account=account_id AND NOT u.disabled AND i.expires>now() AND received>=i.created_at - interval '1 minute' FOR SHARE OF i;
 IF w IS NULL OR kind NOT IN ('DM','Comment') OR received>now()+interval '1 minute' OR received<now()-interval '7 days' THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(delivery,0));
 IF EXISTS(SELECT FROM public.inbox_messages WHERE workspace_id=w AND event=delivery) THEN RETURN; END IF;
 INSERT INTO public.inbox_leads(workspace_id,connection,sender,handle,last_inbound,blocked,paused,stage)
 VALUES(w,connection_id::text,person,display_name,received,stop_requested,stop_requested,CASE WHEN stop_requested THEN 'Closed' ELSE 'New' END)
 ON CONFLICT(workspace_id,connection,sender) DO UPDATE SET
 last_inbound=greatest(inbox_leads.last_inbound,received),updated_at=now(),revision=inbox_leads.revision+1,
 blocked=inbox_leads.blocked OR stop_requested,paused=inbox_leads.paused OR stop_requested,
 stage=CASE WHEN stop_requested THEN 'Closed' ELSE inbox_leads.stage END
 RETURNING id INTO thread;
 INSERT INTO public.inbox_messages(workspace_id,lead,event,channel,body,remote,sent,state)
 VALUES(w,thread,delivery,kind,content,remote_id,received,'inbound');
END $$;
REVOKE ALL ON FUNCTION append_inbound FROM PUBLIC;
GRANT EXECUTE ON FUNCTION append_inbound TO studio_app;

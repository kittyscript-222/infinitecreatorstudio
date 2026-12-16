-- Existing rows retain the original campaign and welcome behavior.
ALTER TABLE public.subscribers ADD COLUMN labels text[] NOT NULL DEFAULT '{}',
 ADD COLUMN attributes jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(attributes)='object');
ALTER TABLE public.campaigns ADD COLUMN settings jsonb NOT NULL DEFAULT '{}',
 ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE public.mail_jobs ADD COLUMN variant text NOT NULL DEFAULT 'A' CHECK(variant IN ('A','B'));
ALTER TABLE public.purchases ADD COLUMN newsletter uuid REFERENCES public.campaigns(id) ON DELETE SET NULL,
 ADD COLUMN edition text CHECK(edition IN ('A','B'));
CREATE INDEX newsletter_orders ON public.purchases(workspace_id,newsletter) WHERE newsletter IS NOT NULL;
ALTER TABLE public.shops ADD COLUMN journey jsonb NOT NULL DEFAULT '{}';

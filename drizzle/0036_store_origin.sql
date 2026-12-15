-- Historical purchases stay unassigned. Removing a result clears the link,
-- preserving order records and download rights.
ALTER TABLE public.purchases ADD COLUMN origin_post uuid
  REFERENCES public.post_results(id) ON DELETE SET NULL;
CREATE INDEX purchases_origin ON public.purchases(workspace_id,origin_post)
  WHERE origin_post IS NOT NULL;

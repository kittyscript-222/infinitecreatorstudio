ALTER TABLE public.post_results ADD COLUMN permalink text;
ALTER TABLE public.instagram_accounts
  ADD COLUMN unranked jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(unranked) = 'array' AND jsonb_array_length(unranked) <= 200);

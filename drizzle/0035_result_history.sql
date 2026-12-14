ALTER TABLE public.post_results
  ADD COLUMN supplemented boolean NOT NULL DEFAULT false,
  ADD COLUMN revision integer NOT NULL DEFAULT 1,
  ADD COLUMN history jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(history) = 'array' AND jsonb_array_length(history) <= 30);
GRANT UPDATE(supplemented) ON public.post_results TO studio_app;

-- Preserve the previous measurement only on change. Keep snapshots on the
-- same tenant-scoped row so account deletion removes the full history.
CREATE FUNCTION public.record_result_change() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF (OLD.reach, OLD.likes, OLD.comments, OLD.saves, OLD.shares) IS DISTINCT FROM
     (NEW.reach, NEW.likes, NEW.comments, NEW.saves, NEW.shares) THEN
    NEW.history := jsonb_build_array(jsonb_build_object(
      'at', to_char(OLD.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'reach', OLD.reach, 'likes', OLD.likes, 'comments', OLD.comments,
      'saves', OLD.saves, 'shares', OLD.shares
    )) || (OLD.history - 29);
  END IF;
  NEW.revision := OLD.revision + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.record_result_change() FROM PUBLIC;
CREATE TRIGGER record_result_change BEFORE UPDATE ON public.post_results
FOR EACH ROW EXECUTE FUNCTION public.record_result_change();

-- Only the verified affiliate can read their own aggregate sales and settlements.
CREATE FUNCTION public.partner_statement() RETURNS TABLE(
 period text,currency text,sales bigint,earned bigint,paid bigint,first_sales bigint
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH ledger AS (
  SELECT s.created_at,s.settled_at,s.currency,s.commission,s.paid_amount,
         s.amount>s.refunded AND NOT s.disputed AS eligible,
         min(s.created_at) FILTER (WHERE s.amount>s.refunded AND NOT s.disputed)
            OVER(PARTITION BY s.workspace_id) AS first_at, s.workspace_id
  FROM public.users u JOIN public.partners p ON p.contact=lower(u.email)
  JOIN public.sales s ON s.affiliate=p.code
  WHERE u.id=public.current_actor() AND NOT u.disabled AND u.email_verified IS NOT NULL
    AND p.decision='approved' AND s.kind<>'store' AND s.status IN ('pending','paid')
 ), activity AS (
  SELECT created_at AS stamp,currency,1 AS sale,commission AS earned,0 AS paid,
         CASE WHEN created_at=first_at THEN workspace_id END AS first_id
  FROM ledger WHERE eligible
  UNION ALL
  SELECT settled_at,currency,0,0,paid_amount,NULL FROM ledger
  WHERE settled_at IS NOT NULL AND paid_amount>0
 )
 SELECT x.period,a.currency,sum(a.sale),sum(a.earned),sum(a.paid),count(DISTINCT a.first_id)
 FROM activity a CROSS JOIN LATERAL (
   SELECT to_char(a.stamp AT TIME ZONE 'UTC','YYYY-MM') AS period
   WHERE a.stamp>=((date_trunc('month',now() AT TIME ZONE 'UTC')-interval '11 months') AT TIME ZONE 'UTC')
   UNION ALL SELECT '30d' WHERE a.stamp>=now()-interval '30 days'
 ) x
 WHERE a.stamp<=now() GROUP BY x.period,a.currency
$$;
REVOKE ALL ON FUNCTION public.partner_statement() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
 FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT FROM pg_roles WHERE rolname=api_role) THEN
   EXECUTE format('REVOKE ALL ON FUNCTION public.partner_statement() FROM %I',api_role);
  END IF;
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.partner_statement() TO studio_app;

CREATE TABLE request_buckets (
 key_hash text PRIMARY KEY CHECK(length(key_hash)=64),
 used integer NOT NULL,
 expires timestamptz NOT NULL
);
CREATE INDEX expired_requests ON request_buckets(expires);
REVOKE ALL ON request_buckets FROM PUBLIC,studio_app;
CREATE FUNCTION reserve_request(bucket text,quota integer,seconds integer) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF seconds NOT BETWEEN 1 AND 86400 OR quota NOT BETWEEN 1 AND 10000 THEN RETURN false; END IF;
 INSERT INTO request_buckets AS r(key_hash,used,expires) VALUES(bucket,1,now()+make_interval(secs=>seconds))
 ON CONFLICT(key_hash) DO UPDATE SET
 used=CASE WHEN r.expires<=now() THEN 1 ELSE r.used+1 END,
 expires=CASE WHEN r.expires<=now() THEN excluded.expires ELSE r.expires END
 WHERE r.expires<=now() OR r.used<quota;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION reserve_request FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reserve_request TO studio_app;
CREATE FUNCTION expire_requests() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 DELETE FROM request_buckets WHERE expires<=now();
$$;
REVOKE ALL ON FUNCTION expire_requests FROM PUBLIC;
GRANT EXECUTE ON FUNCTION expire_requests TO studio_app;

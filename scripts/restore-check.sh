#!/bin/sh
# Isolated rehearsal with synthetic records. No connection to the current application DB.
set -eu
image=${1:-ics:release}
name=ics-restore-$$
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
export DIRECT_DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:5432/postgres"
trap 'docker rm -fv "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$name" --network none --tmpfs /var/lib/postgresql/data:size=512m -e POSTGRES_PASSWORD postgres:16-bookworm@sha256:cd0e9518bda5f2ea667ff84d22795d089720c883f288e215d97ce57437e8ef37 >/dev/null
for i in $(seq 1 60); do
  if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
db(){
 docker exec -i "$name" psql -qAt -U postgres -v ON_ERROR_STOP=1 "$@"
}
db -c 'create role studio_app login nosuperuser nocreatedb nocreaterole nobypassrls'
docker run --rm --network "container:$name" -e DIRECT_DATABASE_URL "$image" node --import tsx scripts/migrate.ts
db <<'SQL'
insert into users(email) values ('recovery@example.test');
insert into workspaces(name,slug,created_by) select 'Recovery','recovery',id from users;
insert into memberships(workspace_id,user_id,role) select id,created_by,'owner' from workspaces;
insert into campaigns(workspace_id,subject,body) select id,'Test','Synthetic message' from workspaces;
SQL
docker exec "$name" pg_dump -U postgres -Fc -f /tmp/recovery.dump postgres
docker exec "$name" createdb -U postgres restored
docker exec "$name" pg_restore -U postgres --exit-on-error --single-transaction -d restored /tmp/recovery.dump
test "$(db -d restored -c 'select count(*) from campaigns')" = 1
test "$(db -d restored -c 'set role studio_app; select count(*) from campaigns')" = 0
test "$(db -d restored <<'SQL'
select id as w,created_by as u from workspaces \gset
set role studio_app;
set app.workspace_id=:'w';
set app.user_id=:'u';
select body from campaigns;
SQL
)" = 'Synthetic message'
echo 'Isolated migration, restore and workspace isolation checks passed'

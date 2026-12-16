#!/bin/sh
# Isolated rehearsal with synthetic records. No connection to the current application DB.
set -eu
image=${1:-ics:release}
name=ics-restore-$$
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
export DIRECT_DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:5432/postgres"
trap 'docker rm -fv "$name" >/dev/null 2>&1 || true' EXIT
postgres='postgres:16-bookworm@sha256:cd0e9518bda5f2ea667ff84d22795d089720c883f288e215d97ce57437e8ef37'
if [ "${GITHUB_ACTIONS:-}" = true ]; then
 postgres=$(sh scripts/ci-image.sh "$postgres")
fi
docker run -d --name "$name" --network none --tmpfs /var/lib/postgresql/data:size=512m -e POSTGRES_PASSWORD "$postgres" >/dev/null
for i in $(seq 1 60); do
  if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
db(){
 docker exec -i "$name" psql -qAt -U postgres -v ON_ERROR_STOP=1 "$@"
}
runtime_password=$(openssl rand -hex 32)
export DATABASE_URL="postgres://studio_app:$runtime_password@127.0.0.1:5432/restored"
db <<SQL
create role studio_app login nosuperuser nocreatedb nocreaterole nobypassrls password '$runtime_password';
SQL
docker run --rm --network "container:$name" -e DIRECT_DATABASE_URL "$image" node --import tsx scripts/migrate.ts
db <<'SQL'
insert into users(email) values ('recovery@example.test');
insert into workspaces(name,slug,created_by) select 'Recovery','recovery',id from users;
insert into memberships(workspace_id,user_id,role) select id,created_by,'owner' from workspaces;
insert into campaigns(workspace_id,subject,body) select id,'Test','Synthetic message' from workspaces;
insert into offers(workspace_id,name,price,currency,details,goal,instructions,keyword)
select id,'Fixture',100,'USD','Fixture','Sell offer','Fixture','demo' from workspaces;
insert into keyword_voice_notes(workspace_id,offer,keyword,audio)
select workspace_id,id,keyword,decode('fffb50c400ff','hex') from offers;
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
select encode(audio,'hex') from keyword_voice_notes;
SQL
)" = 'Synthetic message
fffb50c400ff'
test "$(db -d restored -c 'set role studio_app; select count(*) from keyword_voice_notes')" = 0
runtime(){
 docker run --rm --network "container:$name" --read-only --tmpfs /tmp -e DATABASE_URL -e STUDIO_WORKERS=agents "$image" node --import tsx "$@"
}
runtime -e 'require("./lib/db/runtime.ts").databaseAccess().then(a=>process.exit(a.migrated && a.restricted ? 0 : 1))'
db -d restored -c "insert into worker_schedule(task,started,completed,due) values ('agents',now(),now(),now()+interval '15 seconds')"
runtime scripts/worker-health.ts
db -d restored -c "update worker_schedule set due=now()-interval '5 minutes'"
if runtime scripts/worker-health.ts 2>/dev/null; then
 echo 'Expected overdue scheduler to fail health check' >&2
 exit 1
fi
db -d restored -c "create table policy_fixture(workspace_id uuid)"
runtime -e 'require("./lib/db/runtime.ts").databaseAccess().then(a=>process.exit(a.restricted === false ? 0 : 1))'
echo 'Isolated migration, recovery, tenant policy and scheduler checks passed'

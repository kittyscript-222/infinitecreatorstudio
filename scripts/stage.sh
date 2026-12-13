#!/bin/sh
# A private, provider-free staging stack. Never source the development .env.
set -eu
umask 077
cd "$(dirname "$0")/.."
export STAGE_DIR="$PWD/.local/staging"
export CLAMD_DIR="$STAGE_DIR/scanner"
export WEB_ENV_FILE="$STAGE_DIR/web.env"
export WORKER_ENV_FILE="$STAGE_DIR/worker.env"
export STUDIO_IMAGE="${STAGE_IMAGE:-ics:stage-e66224e}"
compose_stage() {
  docker compose --env-file /dev/null -p ics-stage -f compose.yaml -f compose.staging.yaml "$@"
}
if [ "${1:-}" = init ]; then
  mkdir -p .local
  mkdir "$STAGE_DIR" || { echo "Staging directory exists. Keeping its keys." >&2; exit 1; }
  mkdir "$CLAMD_DIR"
  root=$(openssl rand -hex 32)
  app=$(openssl rand -hex 32)
  printf 'POSTGRES_PASSWORD=%s\n' "$root" > "$STAGE_DIR/postgres.env"
  printf 'DIRECT_DATABASE_URL=postgres://postgres:%s@db:5432/postgres\n' "$root" > "$STAGE_DIR/migration.env"
  printf '%s\n' "$app" > "$STAGE_DIR/role"
  cat > "$WEB_ENV_FILE" <<ENV
DATABASE_URL=postgres://studio_app:$app@db:5432/postgres
APP_URL=http://localhost:3180
ADMIN_HOST=admin.localhost:3180
LOCAL_MAILBOX=false
AUTH_SECRET=$(openssl rand -hex 32)
DELIVERY_SECRET=$(openssl rand -hex 32)
MEDIA_SIGNING_KEY=$(openssl rand -hex 32)
TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32)
ENV
  cp "$WEB_ENV_FILE" "$WORKER_ENV_FILE"
  echo 'STUDIO_WORKERS=agents,mail,publish,audience,domains,insights,refresh,handoff,retention' >> "$WORKER_ENV_FILE"
  exit 0
fi
case "${1:-}" in
  up)
    docker image inspect "$STUDIO_IMAGE" >/dev/null
    compose_stage up -d --wait --wait-timeout 90 db
    if [ "$(compose_stage exec -T db psql -U postgres -Atc "select count(*) from pg_roles where rolname='studio_app'")" = 0 ]; then
      app=$(cat "$STAGE_DIR/role")
      case "$app" in ''|*[!0-9a-f]*) exit 1;; esac
      compose_stage exec -T db psql -U postgres -v ON_ERROR_STOP=1 <<SQL
create role studio_app login nosuperuser nocreatedb nocreaterole nobypassrls password '$app';
SQL
    fi
    compose_stage run --rm --no-deps migrate
    compose_stage up -d --wait --wait-timeout 150 web worker gateway
    ;;
  smoke)
    check_stage() {
      code=$(curl --noproxy '*' -sS --max-time 15 -H "Host: $1:3180" -o /dev/null -w '%{http_code}' "http://127.0.0.1:3180$2")
      printf '%s %s %s\n' "$1" "$2" "$code"
      test "$code" = "$3"
    }
    check_stage localhost /api/health/live 204
    check_stage localhost / 200
    check_stage localhost /login 200
    check_stage admin.localhost /login 200
    check_stage localhost /overview 307
    check_stage localhost /ops 404
    check_stage localhost /api/health/ready 503
    compose_stage exec -T worker node --import tsx scripts/worker-health.ts
    ;;
  status) compose_stage ps ;;
  check) compose_stage exec -T web node --import tsx scripts/readiness.ts ;;
  stop) compose_stage stop ;;
  *) echo "Usage: sh scripts/stage.sh init|up|smoke|status|check|stop" >&2; exit 1 ;;
esac

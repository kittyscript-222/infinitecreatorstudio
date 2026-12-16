#!/bin/sh
# Resolve the exact Docker Hub manifest used by the release. A mirror must
# serve the same content digest. Never retry failed application build steps.
set -eu
ref=$1
case "$ref" in
  node:*@sha256:*|postgres:*@sha256:*) ;;
  *) echo "Invalid image reference" >&2; exit 1 ;;
esac
printf '%s\n' "$ref" | grep -Eq '^(node|postgres):[a-z0-9.-]+@sha256:[a-f0-9]{64}$' || exit 1
for prefix in '' 'mirror.gcr.io/library/' ''; do
  image="${prefix}${ref}"
  if docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image" >&2; then
    printf '%s\n' "$image"
    exit 0
  fi
  echo "::warning::Unable to retrieve pinned ${ref%%:*} image from ${prefix:-Docker Hub}" >&2
  sleep 4
done
echo "::error::Pinned ${ref%%:*} image unavailable from both registries" >&2
exit 1

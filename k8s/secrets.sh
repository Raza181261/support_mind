#!/usr/bin/env bash
# Creates the cluster Secret from the project's root .env (the same one Docker Compose uses).
# The secret is never written to a file in git.
set -euo pipefail
cd "$(dirname "$0")"

NS=supportmind
ENV_FILE="${ENV_FILE:-../.env}"

if kubectl -n "$NS" get secret supportmind-secrets >/dev/null 2>&1; then
  echo "Secret supportmind-secrets already exists (delete it to create it again)."
  exit 0
fi
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. It needs POSTGRES_PASSWORD and JWT_ACCESS_SECRET."; exit 1; }

# Only the keys the cluster needs
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
grep -E '^(POSTGRES_PASSWORD|JWT_ACCESS_SECRET|OPENROUTER_API_KEY|GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|N8N_WEBHOOK_TOKEN)=' "$ENV_FILE" > "$tmp" || true
grep -q '^POSTGRES_PASSWORD=' "$tmp" && grep -q '^JWT_ACCESS_SECRET=' "$tmp" \
  || { echo "$ENV_FILE must contain POSTGRES_PASSWORD and JWT_ACCESS_SECRET."; exit 1; }

kubectl -n "$NS" create secret generic supportmind-secrets --from-env-file="$tmp"
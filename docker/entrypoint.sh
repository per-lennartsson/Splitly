#!/bin/sh
set -e

# Refuse to start (and to migrate the database) with a broken configuration.
# This runs when the container starts, never during `next build`.
missing=""
for name in BETTER_AUTH_URL BETTER_AUTH_SECRET AUTHENTIK_ISSUER AUTHENTIK_CLIENT_ID AUTHENTIK_CLIENT_SECRET; do
  eval "value=\${$name:-}"
  case "$value" in
    *[![:space:]]*) ;;
    *) missing="$missing $name" ;;
  esac
done
if [ -n "$missing" ]; then
  echo "FATAL: required environment variables are missing or empty:$missing (see docs/deploy.md)" >&2
  exit 1
fi
if [ "$BETTER_AUTH_SECRET" = "change-me-generate-a-real-secret" ]; then
  echo "FATAL: BETTER_AUTH_SECRET is the example value from .env.example. Generate one: openssl rand -base64 32" >&2
  exit 1
fi

echo "Running database migrations..."
node node_modules/prisma/build/index.js migrate deploy --schema=./prisma/schema.prisma

echo "Starting app..."
exec "$@"

#!/bin/sh
set -eu

PRISMA_LOG=$(mktemp)
MAX_ATTEMPTS="${PRISMA_MIGRATE_MAX_ATTEMPTS:-20}"
ATTEMPT=1

run_migrations() {
  if (cd /app/api && ./node_modules/.bin/prisma migrate deploy >"$PRISMA_LOG" 2>&1); then
    cat "$PRISMA_LOG"
    return 0
  fi
  cat "$PRISMA_LOG"
  return 1
}

echo "Applying database migrations (prisma migrate deploy)..."
while [ "$ATTEMPT" -le "$MAX_ATTEMPTS" ]; do
  if run_migrations; then
    break
  fi

  if grep -qE "P1001|P1003" "$PRISMA_LOG"; then
    echo "Database not ready (attempt $ATTEMPT/$MAX_ATTEMPTS). Retrying in 3s..."
    ATTEMPT=$((ATTEMPT + 1))
    sleep 3
    continue
  fi

  echo "Prisma migrate deploy failed with a non-recoverable error."
  exit 1
done

if [ "$ATTEMPT" -gt "$MAX_ATTEMPTS" ]; then
  echo "Prisma could not reach the database after $MAX_ATTEMPTS attempts."
  exit 1
fi

rm -f "$PRISMA_LOG"

echo "Starting services..."
exec supervisord -c /etc/supervisord.conf

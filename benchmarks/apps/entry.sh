#!/bin/bash
set -euo pipefail
export BENCH_APP="$1" STACK="$2" MODE="$3" BENCH_URL=http://127.0.0.1:3100
mkdir /tmp/run
cd /tmp/run
ln -s /app/node_modules .
cp -r /app/clients .
cp -r "/app/fixtures/$BENCH_APP/$STACK" case
# Both Hono screens use the same test-only Drizzle control.
if [[ $STACK == vit ]]; then
  cp "/app/fixtures/$BENCH_APP/tan/"{domain.ts.in,schema.ts.in,schema.sql} case/
fi
cp /app/*.in .
find . -name '*.in' -type f | while read -r p; do mv "$p" "${p%.in}"; done
initdb -U bench_admin --auth=trust --encoding=UTF8 --locale=C -D /tmp/pg >/dev/null
pg_ctl -D /tmp/pg -o "-k /tmp -h 127.0.0.1 -F" -l /tmp/pg.log -w start
psql -X -v ON_ERROR_STOP=1 -h /tmp -U bench_admin postgres <<'EOF'
CREATE ROLE member LOGIN;
ALTER ROLE member SET statement_timeout='2s';
CREATE DATABASE bench OWNER member;
EOF
if [[ $MODE == generated ]]; then
  rm case/domain.*
  cp generated.ts case/domain.ts
  cat >/tmp/run/plan.json
  cp "/app/fixtures/$BENCH_APP/tan/schema.sql" case/schema.sql
  if [[ $BENCH_APP == booking ]]; then sed -i 's/owner/holder/g' case/schema.sql; fi
fi
psql -X -v ON_ERROR_STOP=1 -h /tmp -U member bench -f case/schema.sql
node start.mjs &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for n in {1..120}; do
  test ! -f /tmp/listening || break
  kill -0 "$pid"
  sleep 0.1
done
test -f /tmp/listening
node_modules/.bin/playwright test browser.spec.mjs --reporter=line --workers=1 --retries=0 --timeout=25000

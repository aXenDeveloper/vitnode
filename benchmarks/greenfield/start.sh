#!/bin/bash
set -euo pipefail
export DATABASE_URL="postgres://writer@127.0.0.1:5432/blank"
export PGUSER=writer PGDATABASE=blank PGHOST=127.0.0.1 PGPORT=5432
mkdir /tmp/app
cd /tmp/app
cp -R /deps/node_modules node_modules
node -e 'const p=require("/deps/package.json");require("fs").writeFileSync("package.json",JSON.stringify({...p,type:"module"}))'
# The stream contains only the generated files, with paths fixed by the host.
tar -xf - --no-same-owner
initdb -U dbadmin --auth=trust --encoding=UTF8 --locale=C -D /tmp/pg >/dev/null
pg_ctl -D /tmp/pg -o "-k /tmp -h 127.0.0.1 -F" -l /tmp/pg.log -w start
psql -X -v ON_ERROR_STOP=1 -h /tmp -U dbadmin postgres <<'EOF'
CREATE ROLE writer LOGIN;
ALTER ROLE writer SET statement_timeout='5s';
CREATE DATABASE blank OWNER writer;
EOF
# Compile submitted modules only inside the isolated container.
if [[ -f benchmark-model.mjs ]]; then
  node benchmark-model.mjs
fi
psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" -f schema.sql
if [[ -f benchmark-seed.sql ]]; then
  PGOPTIONS="-c statement_timeout=150s" psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" -f benchmark-seed.sql
fi
if [[ $1 == next ]]; then
  PGRST_DB_URI="$DATABASE_URL" PGRST_DB_ANON_ROLE=writer PGRST_SERVER_PORT=3001 postgrest &
  exec node_modules/.bin/next dev --webpack -H 127.0.0.1 -p 3100
fi
exec node_modules/.bin/vite --host 127.0.0.1 --port 3100 --strictPort

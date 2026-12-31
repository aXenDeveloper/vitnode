#!/bin/bash
set -euo pipefail

docker run -i --rm --network=none --cap-drop=ALL --security-opt=no-new-privileges \
  --memory=5g --read-only --tmpfs=/tmp:rw,exec,nosuid,size=3g,mode=1777 \
  --shm-size=256m --entrypoint bash blank -eu -c '
    cd /tmp
    ln -s /deps/node_modules node_modules
    echo "{\"type\":\"module\"}" > package.json
    cat > scale.mjs
    initdb -U tester --auth=trust --encoding=UTF8 --locale=C -D /tmp/pg >/dev/null
    pg_ctl -D /tmp/pg -o "-k /tmp -h 127.0.0.1 -F" -l /tmp/pg.log -w start
    export PGUSER=tester PGDATABASE=postgres PGHOST=127.0.0.1 PGPORT=5432
    export DATABASE_URL="postgres://tester@127.0.0.1:5432/postgres"
    node scale.mjs
    node_modules/.bin/tsc --skipLibCheck --noEmit --target es2022 --module nodenext --strict tables.ts
  ' < benchmarks/greenfield/scale.mjs.in

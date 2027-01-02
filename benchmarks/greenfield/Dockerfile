FROM node:24-bookworm-slim AS node
FROM postgrest/postgrest:v12.2.3 AS rest
FROM mcr.microsoft.com/playwright:v1.56.1-noble
COPY --from=node /usr/local/ /usr/local/
COPY --from=rest /bin/postgrest /usr/local/bin/postgrest
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-16 && rm -rf /var/lib/apt/lists/*
ENV PATH="/usr/lib/postgresql/16/bin:/usr/local/bin:${PATH}" HOME=/tmp PLAYWRIGHT_BROWSERS_PATH=/ms-playwright NEXT_TELEMETRY_DISABLED=1
WORKDIR /deps
RUN node --version && postgrest --version && npm install --no-audit --no-fund --save-exact --legacy-peer-deps \
  @playwright/test@1.56.1 react@19.2.3 react-dom@19.2.3 next@16.3.8 \
  @supabase/postgrest-js@1.21.3 @tanstack/react-router@1.171.0 @tanstack/react-start@1.170.1 \
  @vitejs/plugin-react@6.3.1 vite@8.4.4 postgres@3.4.7 hono@4.10.8 drizzle-orm@1.0.0-rc.6 zod@4.1.12 typescript@5.9.3 @types/react@19 @types/node@24
COPY json-resource.ts /tmp/src.ts
RUN mkdir -p node_modules/@vitnode/api/lib && node --disable-warning=ExperimentalWarning --input-type=module -e 'import fs from "node:fs";import {stripTypeScriptTypes} from "node:module";fs.writeFileSync("node_modules/@vitnode/api/lib/json-resource.js",stripTypeScriptTypes(fs.readFileSync("/tmp/src.ts","utf8")))' && \
  echo '{"name":"@vitnode/api","type":"module","exports":{"./lib/json-resource":"./lib/json-resource.js"}}' > node_modules/@vitnode/api/package.json
COPY query-resource.ts /tmp/query.ts
RUN node --disable-warning=ExperimentalWarning --input-type=module -e 'import fs from "node:fs";import {stripTypeScriptTypes} from "node:module";const root="node_modules/@vitnode/api/";fs.writeFileSync(root+"lib/query-resource.js",stripTypeScriptTypes(fs.readFileSync("/tmp/query.ts","utf8")).replace("./json-resource","./json-resource.js"));const pkg=JSON.parse(fs.readFileSync(root+"package.json"));pkg.exports["./lib/query-resource"]="./lib/query-resource.js";fs.writeFileSync(root+"package.json",JSON.stringify(pkg))'
COPY use-json-resource.ts /tmp/hook.ts
RUN mkdir -p node_modules/@vitnode/core/hooks && node --disable-warning=ExperimentalWarning --input-type=module -e 'import fs from "node:fs";import {stripTypeScriptTypes} from "node:module";fs.writeFileSync("node_modules/@vitnode/core/hooks/use-json-resource.js",stripTypeScriptTypes(fs.readFileSync("/tmp/hook.ts","utf8")))' && \
  echo '{"name":"@vitnode/core","type":"module","exports":{"./hooks/use-json-resource":"./hooks/use-json-resource.js"}}' > node_modules/@vitnode/core/package.json
COPY start.sh /deps/start.sh
USER pwuser
ENTRYPOINT ["bash","/deps/start.sh"]

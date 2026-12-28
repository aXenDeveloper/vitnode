FROM oven/bun:1.5.0 AS bun
FROM node:24-bookworm-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /workspace
ENV TURBO_TELEMETRY_DISABLED=1 VITNODE_DEV_DEVTOOLS=0 VITNODE_WEB_URL=http://app:3000
COPY . .
RUN bun install --frozen-lockfile
RUN bun run build:scripts && bun run build:plugins
COPY benchmarks/config.ts apps/demo/src/vitnode.api.config.ts
RUN bun run --cwd apps/demo build
WORKDIR /workspace/apps/api
CMD ["bun", "run", "vitnode", "db", "migrate", "--yes"]

FROM bun AS app
WORKDIR /app
COPY --from=build --chown=bun:bun /workspace/apps/demo/.output ./.output
COPY benchmarks/probe.ts .
USER bun
CMD ["bun", "--preload", "./probe.ts", ".output/server/index.mjs"]

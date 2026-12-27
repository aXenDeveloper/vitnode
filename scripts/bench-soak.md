# API and TanStack Start soak benchmark

Run on Linux with Node 24, Bun 1.5.0 and a clean checkout. Use a disposable local PostgreSQL database. The API runs its normal cron jobs, which can modify the database. Leave both app directories free of local `.env` files. The runner passes only the database URL, a fresh cron secret, local server settings, production mode and PATH to the child process.

## Build once

From the repository root, [set up the workspace and database](../apps/demo/content/docs/dev/contribution.mdx) and export `POSTGRES_URL` in the shell. For the load test, seed a public forum with a page of text topics and keep it unchanged. Stop other development servers.

```sh
bun run build
bun run --cwd apps/api build:aot
bun run --cwd apps/demo build:aot
```

The optional web command compiles the existing Nitro **Bun** build and embeds `.output/public`. Compile again after rebuilding the site. Compiling just the server entry can render dynamic routes while returning 404 for the client assets. Only include public files in that directory. Launch standalone executables with their environment set explicitly. This command does not target Cloudflare Workers.

## Measure

Each command starts and stops one process. Pass the server command directly, without a shell or a supervisor. The sampler reads the spawned PID. Use an absolute path for the runtime or executable. The working directory for the server is `apps/api` or `apps/demo`.

```sh
node scripts/bench-soak.mjs api "$(command -v bun)" src/index.ts > api.jsonl
node scripts/bench-soak.mjs api "$PWD/apps/api/dist/vitnode-api" > api-aot.jsonl
node scripts/bench-soak.mjs ssr "$(command -v bun)" .output/server/index.mjs > ssr.jsonl
node scripts/bench-soak.mjs ssr "$PWD/apps/demo/.output/server/vitnode-ssr" > ssr-aot.jsonl
```

To compare Bun versions, change the runtime path and use the same dependencies and Nitro output. To reproduce an older API entry, copy it beside `src/index.ts` so its relative imports resolve. For parallel runs, pin servers to separate cores with `taskset` and give clients and PostgreSQL their own CPU time.

After one successful database readiness probe, the runner takes three measurements.

| Phase | Duration | Client traffic |
| --- | ---: | --- |
| Idle | 5 min | None |
| Load | 20 min | 4 feed reads/s or 24 SSR renders/min |
| Recovery | 5 min | None |

For a separate 15-minute idle measurement, add `--idle-only` before `api` or `ssr`. Use a fresh, migrated database per process with no queued work. This mode needs no forum fixture.

```sh
node scripts/bench-soak.mjs --idle-only ssr "$PWD/apps/demo/.output/server/vitnode-ssr"
```

The API reads the guest forum feed. SSR requests `/forum?sort=new` with the in-process API enabled. Each render makes several internal reads, so its client rate is lower to stay within the default limit. The runner requires HTTP 200, complete HTML with topic links and `x-vitnode-cache: BYPASS` on SSR. It checks the decompressed feed body or the ordered topic links on every request. Compare the final `fingerprint` across variants for each workload. The benchmark does not run browser JavaScript.

## Read the JSON lines

Every ten seconds the runner prints current RSS in MiB, CPU milliseconds since the previous sample and the cumulative request count for the phase. Each phase ends with a summary. For example, `grep '"phase":' ssr-aot.jsonl` shows the three summaries.

- `cpuPercent` is user and system process time divided by wall time. One fully busy logical CPU is 100%. Scheduled work is included. PostgreSQL and the load generator are separate processes.
- `meanRSS` averages the phase's initial sample and ten-second samples. `peakMiB` is the Linux process high-water mark since launch. RSS includes resident mapped pages, so it is different from JS heap size.
- `cpuPerRequest`, `firstMs`, `p50`, `p95` and `p99` are in milliseconds. The first request is included in the distribution. Check elapsed time and completed requests before comparing fixed rates.
- A single run describes that machine and workload. Use repeated runs and a longer observation window to investigate memory growth.

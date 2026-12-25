# 06 — Make derived data rebuilds safe to retry

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 06 in this session. Follow the shared verification and handoff rules.

**Dependencies** — 04 for the effect contract. 02 for standalone invocation.

## Goal

Give an external caller a reliable way to rebuild derived data after a committed set of historical writes. The caller must be able to resume maintenance after process loss without publishing content twice, losing a later change or sending old notifications.

## Implementation

1. Trace `packages/api/src/models/queue.ts`, `modules/queue/lib/process-queue-tasks.ts`, `modules/search/lib/rebuild.ts`, `modules/search/tasks/rebuild-index.task.ts`, `modules/reactions/tasks/recount-reputation.task.ts`, `content/server/{search-sync,revalidate-bridge,page-cache,attribution-effects}.ts`, and `plugins/forum/src/api/lib/{events,stats-cache}.ts`. Inspect current queue semantics, task retention and failure handling. Keep any unrelated queue or search edits intact.
2. Define a typed, serializable description of the required work, scoped to affected plugin, type and records or a sealed generation. Reuse job 04's result. The host persists its source mapping and pending operations **inside the same transaction** as the write. Offer a clean way to capture or dispatch the work with the caller's transaction. No generic framework table for migration runs. Check each forwarding layer if passing `tx` to queue dispatch.
3. For each operation choose an existing idempotent synchronous primitive with observable success, or a queued primitive with verifiable completion. Verify actual postconditions. A helper returning void or logging an error may not signal success. Prefer a small explicit contract over redesigning the queue. Never claim completion based on a missing task row. Keep status distinct for accepted, deduplicated, failed, unresolved and completed work.
4. Address the race between a running rebuild and a later batch commit. Work sealed after the rebuild's snapshot needs its own coverage. Use a follow-up after the older operation finishes, verified generation coverage, or another proven ordering strategy. Avoid concurrent destructive rebuilds and unbounded retry loops. A worker that dies before acknowledging success must be recoverable through the host's pending record and idempotent replay.
5. Handle canonical search and configured providers, visibility and access cache invalidation, affected page revalidation and sitemap effects as appropriate. Reuse Forum's own statistics invalidation mechanism in the plugin. Do not import Forum into API. Trigger reputation recount only when applicable and explicitly requested. Recompute from canonical state, never increment totals on retry. Respect immediate privacy updates, including removed names and revoked files.
6. Describe the minimum host bookkeeping for per-operation completion, attempts, leases, stale-claim recovery and retry. The external caller owns persistence and scheduling. The framework supplies reusable operations and truthful results. Return actionable structured failures without content bodies or secrets.

## Acceptance

Trace crashes before commit, after commit before dispatch, after dispatch before receipt storage, and after successful work before acknowledgement. Include partial success across two different maintenance operations, a duplicate queue request, and a later batch arriving during a rebuild. Record evidence or missing guarantees for each case. Jobs 07–09 must have exact exported signatures and a recovery recipe.

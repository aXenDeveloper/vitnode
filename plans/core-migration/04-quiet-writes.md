# 04 — Import content without sending live notifications

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 04 in this session. Follow the shared verification and handoff rules.

**Dependencies** — 03 for the integrated write path.

## Goal

Compose trusted historical writes with an explicit, per-operation policy. Importing an old discussion must generate no new conversations or messages. Retain the state required for a normal future edit.

## Implementation

1. Trace plain and editorial service calls through `packages/api/src/content/server/{write-effects,editorial-effects,emit,mentions,auto-follow,auto-translate-on-write,visibility-effects,attribution-effects}.ts`, the mention sync in `packages/api/src/lib/mentions/sync.ts`, queue dispatch and Forum plugin listeners. Identify which effects run inside a transaction, after commit or indirectly through listeners. Record their owners.
2. Add one explicit historical server path, using job 03's contract where available. Keep live writes on the existing path. No process-global flags, environment toggles, impersonation, generic public bypasses, or blanket muting of the event bus. Ensure a concurrent live publish remains unaffected.
3. Preserve validation, audit, revision history, attribution conflicts, attachment bindings, required references and access checks. Suppress historical email, push, inbox notifications, live broadcasts, automatic follows, AI translations and unrelated paid work. Avoid replaying normal publish events to rebuild derived data. Classify each essential listener as transactional or deferred. If a distinct event is genuinely required, follow the repository's event and documentation rules.
4. Reuse the mention parser and identity rules to record the historical mention baseline without notification or retraction delivery. It must participate in rollback. On a subsequent normal edit, unchanged mentions stay silent and genuinely new mentions follow the existing policy. Examine same-content edits, hidden content and later publication. Avoid treating imported users as new subscribers.
5. Define a small typed description of work that remains, consumable by job 06 within the caller's transaction. Keep it bounded and free of private bodies and credentials. Do not keep full editorial outcomes in memory after a batch. Preserve immediate privacy-sensitive invalidation on a live site. If deferred work cannot guarantee safe live visibility, require an isolated target and make that constraint explicit.

## Acceptance

List each effect, its historical behavior, how it is recovered, and the ordinary path that still handles it. Demonstrate that failure rolls back the content and its transactional state. Exercise an ordinary publish in parallel with a historical one using existing fake services. Hand off unresolved checks to job 05.

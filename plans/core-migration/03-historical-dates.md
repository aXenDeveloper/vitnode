# 03 — Preserve historical dates and moderation state

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 03 in this session. Follow the shared verification and handoff rules.

**Dependencies** — None.

## Goal

A trusted server caller can import a historical topic and reply without replacing the original timeline with the import time. Keep ordinary member and AdminCP input contracts unchanged.

## Implementation

1. Trace `packages/api/src/content/server/` including `service.ts`, `editorial-service.ts`, `insert-record.ts`, `column-builders.ts`, `publication.ts`, `visibility.ts`, `public-close-routes.ts`, revisions, delivery logic and audit. Confirm capabilities on `plugins/forum/src/database/{topics,comments}.ts`. Look for existing transactional hooks before adding new ones.
2. Define a typed server-only input separate from content fields, with explicit actor and caller transaction support. Decide how to expose it so job 04 can compose it into a single historical write. Keep unknown request properties rejected or stripped according to current behavior and ensure no request option can activate the trusted path. No system-field mass assignment, direct host SQL patches, or changes to database defaults for normal writes.
3. Support historical `createdAt`, `updatedAt`, and first `publishedAt`. Where the definition supports moderation, support `hiddenAt` and `closedAt`, with valid actor references or an explicit unknown actor. Document omitted versus null values, time zones, precision and defaults. Reject invalid dates and impossible state combinations, including an edit predating creation. Do not invent dates for an unknown action or schedule future content accidentally. Avoid assuming that a late moderation action updates the original edit date.
4. Keep existing validation, content ID strategies, slug reservation, parent and thread placement, field ownership, visibility, revision snapshots and provenance in a single transaction. Make the resulting state consistent for both ordinary and editorial services where supported. Fail explicitly on unsupported features or localized variants instead of partially applying dates.
5. Account for `$onUpdate`, publish, hide and close transitions. Verify persisted values after all relevant mutations. Preserve the real time and actor of the import in audit data. The first subsequent ordinary edit must update the normal edit clock. An import retry must not overwrite a later human edit. The external caller owns record identity and replay decisions.

## Acceptance

Demonstrate the timeline of a published topic, a hidden reply, and a closed topic under a fixed clock, including a rollback case and an ordinary edit. Existing request and AdminCP paths cannot backdate or force moderation state. Provide a clear contract table for job 05 and job 08. This job does not change delivery or notification policy.

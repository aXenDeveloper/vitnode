# 07 — Process bounded batches with caller-owned transactions

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 07 in this session. Follow the shared verification and handoff rules.

**Dependencies** — 01–04 and 06. Resolve any related failures from 05 first.

## Goal

Enable bounded historical writes from an external program. Prove a single thread can be built atomically with its attribution, bindings, host mapping and pending finalization. A larger run must keep memory proportional to the active batch.

## Implementation

1. Inspect the contracts delivered in 01–06, `packages/api/src/content/server/{batch-write,insert-record,service,editorial-service,attributions,file-bindings}.ts` and `lib/sql-batches.ts`. The current batch update helper handles homogeneous updates. Do not infer that it can create editorial content. Reuse the normal service path and existing transaction options. Add a public helper only for a demonstrated gap. If the current API composes correctly, supply a concrete consumer recipe instead of another abstraction.
2. Support a caller-defined transaction per bounded unit. Keep parent-before-child ordering, stable result correlation, all supported ID types, slug reservation and input validation. Join the provided transaction throughout. No hidden independent commits, per-row network dispatches, or one huge transaction for the full import. Use bulk reads for shared lookups where safe. Bound SQL parameters, concurrency and result retention. Do not sacrifice record-level authorization or revision rules to reduce query count.
3. Demonstrate a topic and a guest reply with a target private file already stored by another user. Resolve verified attachment metadata and a historical attribution within the appropriate transaction. Treat conflicts explicitly. Roll back the unit on required binding failure or persist a verified safe placeholder under an explicit documented policy. No orphaned file link, duplicate initial reply, synthetic user or automatic restoration of removed identities.
4. Ensure the caller can persist its own stable mapping, checkpoint and job 06 work in that transaction. Resolve retries by source identity in caller code. Address the concurrent first-insert race using a host-owned uniqueness constraint and transaction retry. On a committed mapping, recover outstanding maintenance without recreating content. Never reapply source values over later human edits. Treat external file storage separately from transactional database state.
5. Return compact identifiers and maintenance instructions, not a growing list of all imported documents. Support backpressure by awaiting each bounded write. Specify behavior on cancellation before and between units and on failure halfway through a unit.

## Acceptance

Use synthetic examples with a batch size of two and at least three units. Include one deliberate failure, a retry, an interruption after commit and repeated execution. Demonstrate no duplicates or holes and no success signal before commit. Explain where memory, batch size and SQL parameter bounds are enforced. Leave all source-specific checkpoint logic outside the shipped framework. Hand off a small working call sequence for the guide and consumer tests.

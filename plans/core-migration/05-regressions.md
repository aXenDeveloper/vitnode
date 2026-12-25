# 05 — Test access, lifecycle, historical writes and mentions

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 05 in this session. Follow the shared verification and handoff rules.

**Dependencies** — Test every completed part of 01–04.

## Goal

Use this dedicated test session for the behavior implemented in jobs 01–04. Reopen the current diff and handoffs. Find the existing owner tests before adding cases. Do not write tests for speculative APIs. If a capability is missing, record the gap and test independent capabilities.

## Regression matrix

| Area       | Scenarios and assertions                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access     | In one batch include allowed and denied records, the same private file referenced from two parents, video, audio, an image, a non-image claiming to be an image, stale IDs and a forged preview. Compare rich-text projection, ordinary file fields and the actual download response. Preserve existing 403 and 404 semantics. Test an unbound third-party upload and a move to a restricted forum. Check no private metadata escapes. |
| Runtime    | Valid and colliding plugin registrations, optional Redis absent, injected and owned resources, startup failure after a resource opens, callback failure, repeated cleanup, sequential and concurrent scopes. Assert no listener, consumer, timer leak, session or implicit root privilege. An ordinary HTTP request must still use its own context.                                                                                    |
| Dates      | Fixed clock. Import a published topic, a hidden reply and a closed record, then read the persisted state. Assert original creation, edit, first publication, moderation dates, actor and audit time. Exercise invalid dates, unsupported states, rollback, first live edit and attempts through public and AdminCP input.                                                                                                              |
| Effects    | Observe real service boundaries for notifications, mail, live delivery, queue and AI using spies or fakes. A historical write persists baseline mentions without delivery, a later edit adding one mention targets only the new member, and a concurrent normal publish retains ordinary behavior. No pending state survives rollback.                                                                                                 |
| Provenance | An attributed guest has no account ownership. An anonymous record never regains an erased name on retry. A confirmed private file remains scoped to the intended record and field. Failed confirmation cannot leave a public link.                                                                                                                                                                                                     |

## Test discipline

Use small synthetic fixtures. Start with `packages/api/src/tests/{content-provenance,content-access,memory-db,cache,content-notification-fixtures}.ts`, the existing file protection and download tests, and `content/server/permission-matrix.test.ts` where applicable. Use the actual dependency seams, fake timers, and isolated projects for process-wide state. A fake that cannot represent rollback or database-generated time is not evidence of those behaviors. Strengthen the seam or document the limitation.

Run the relevant Vitest projects once. If a regression fails, confirm that the expectation matches the agreed behavior, fix the narrow production issue and rerun affected failures. Do not solve a regression by weakening the assertion. Record precise remaining evidence gaps and any hard blocker for jobs 06–09.

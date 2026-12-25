# VitNode Core — overnight work queue

These are implementation briefs for Claude Code. Open the **VitNode framework** checkout at `/Users/axenmacbookprom5pro/Documents/vitnode`, on `canary`. Use the same checkout for every job. Queue the nine messages from [QUEUE.md](QUEUE.md) in order, one per session. End each session after its handoff. Keep sessions sequential so later jobs see the earlier edits. The queue is one overall change with two separate regression sessions.

## Outcome

A trusted external program can use a host's VitNode API configuration to create a backdated forum topic and a guest reply with a confirmed private attachment, commit its own mappings and pending maintenance atomically, then resume after interruption. Historical activity stays quiet. A normal edit made immediately afterwards behaves normally. The external program owns source interpretation, ID mapping, checkpoints and operator decisions. The framework owns its content invariants, safe effect handling, reusable maintenance operations and public server contracts.

| Job                          | Work                                                       |
| ---------------------------- | ---------------------------------------------------------- |
| [01](01-attachments.md)      | Align attachment access and metadata                       |
| [02](02-script-context.md)   | Run server services from a standalone script               |
| [03](03-historical-dates.md) | Preserve historical dates and moderation state             |
| [04](04-quiet-writes.md)     | Import content without sending live notifications          |
| [05](05-regressions.md)      | Test access, lifecycle, historical writes and mentions     |
| [06](06-finalization.md)     | Make derived data rebuilds safe to retry                   |
| [07](07-batches.md)          | Process bounded batches with caller-owned transactions     |
| [08](08-docs.md)             | Document a complete, recoverable import                    |
| [09](09-acceptance.md)       | Verify the public API from a consumer and report readiness |

## Rules for every job

1. Read the current repository instructions, this file, your job, and the latest local `plans/core-migration/progress.md` if present. Inspect the actual code and public exports before deciding what to add. The planning baseline was `1d61dd478` with extensive unrelated edits. Recheck the branch, status, relevant staged and unstaged diffs, and untracked files. Do not change branches. Stop changes on an unexpected checkout. Treat the current files as the starting point. Do not restore, stash, clean, stage, commit, push, publish, open a PR or discard anyone's work.
2. Keep changes in this checkout. Do not access legacy software, the real archive, application credentials, the separate migrator checkout, production endpoints, or running databases. Use invented data, in-memory test doubles and local package builds. No network deliveries, external queues, deployments, dependency upgrades or destructive operations. Do not run `db:prepare`, apply migrations, or start a server. Prefer existing schema and services. A new persisted framework schema needs a documented reason and separate review before application.
3. Do not implement the migration CLI, per-source adapters, password conversion, SSO linking, role mapping, operator UI or a second queue framework. Do not encode external table names, source IDs, import progress tables or Forum-specific knowledge in generic API code. Keep the dependency direction from Core and plugins to API. Share browser-safe types only where needed. Never hand-edit generated files, compiled output, or dependencies.
4. Work autonomously on reversible choices. Make the smallest compatible change, document decisions and continue. If concurrent work overlaps, reread the exact hunk. Integrate with it only when the intent is clear. Otherwise leave the disputed hunk untouched and record the precise blocker. Be especially careful with `packages/api/src/models/queue.ts`, search, translation jobs and their docs. Never suppress errors, disable tests, add unconditional permission grants or weaken type checks to finish a job.
5. The suggested names describe behavior. Prefer existing conventions and extend proven code. Use server-only package entry points, typed arguments and explicit transaction boundaries. Keep ordinary route DTOs, default lifecycle, existing plugin APIs and request behavior compatible. Add concise English JSDoc to new or changed public APIs, including ownership, errors and examples where useful. Use the local `vitnode-docs` skill for MDX edits.
6. Treat a missing dependency as a scoped blocker. Confirm it in code, work on independent portions, and never invent a fallback contract or mark untested behavior complete. If an earlier job already delivered a capability, verify it and skip duplicate work. Do not work on another job within this session. If the queue reuses a session, start a fresh session for jobs 05 and 09 to meet the repository's regression-test rule.

## Verification and handoff

- Implementation jobs run relevant existing tests and focused type or build checks once when applicable. Write new regression tests only in the dedicated later sessions. Use the repository's Vitest projects and check local scripts before running them. No tests against real services. Keep a record of what ran, including failures. Do not repeatedly run passing checks against unchanged code. Regenerate through normal build commands when exports change. Run `bun run build:scripts` if CLI code changed.
- Job 09 owns the overall release checks in this queue. Use `bun run` for repository scripts. Follow the root testing and performance rules. Avoid repository-wide autofixes touching unrelated dirty files. If unsafe, limit fixes to owned changes, run the read-only lint check, and state the deviation. Never repair unrelated failures. No changes to app screens are requested.
- End each job with a concise entry in `plans/core-migration/progress.md`. Create it if absent. Append a new entry for retries. Log the job number, **DONE**, **PARTIAL** or **BLOCKED**, changed files, actual exported names and signatures, behavior and decisions, checks with results, outstanding tests and exact blockers. Include a short next-job note. Do not copy secrets, content bodies, environment dumps, or large logs. The next session must verify prior claims against the files.
- If a check fails, diagnose and correct in-scope issues and rerun the failing check. A required check that could not run is an evidence gap. In the final job, distinguish a local build from a published package, simulated recovery from a real database trial, and framework readiness from permission to migrate data.

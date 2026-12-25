# Core migration: results

2026-12-25, branch `canary`, working tree on `1d61dd478`. Nothing is staged, committed or published.

## Verdict

**Ready for a local consumer trial. Not ready to migrate data.** A program outside the repository, using locally packed packages, imported a backdated forum topic and a guest's reply with another member's private file. Its process died right after the commit. A second process with the same config finished the work, nobody was notified, and only the permitted reader could open the file. The next edit behaved like any other. All of this ran on an in-memory database, so nothing here proves locking, crash recovery or generated columns in PostgreSQL. The published packages don't contain these functions yet.

## Jobs

| Job | Status | Reviewed in job 09 |
| --- | --- | --- |
| 01 Attachments | DONE | Holds, with job 05's fix |
| 02 Script context | DONE | Holds. Its bootstrap isn't in the client or Worker bundle |
| 03 Historical dates | DONE | Holds. Its note on unchanged saves was corrected by job 05 |
| 04 Quiet writes | DONE | Holds |
| 05 Regressions | DONE | Its fixture is reused and extended here |
| 06 Finalization | DONE | **One defect, fixed in job 09**, see below |
| 07 Batches | DONE | Holds. Now has tests |
| 08 Docs | DONE | The guide's code runs as printed on Node (with tsx) and Bun. Its pages build |
| 09 Acceptance | DONE | This report |

No job is blocked.

### The defect

`expireForumStats` wrote a random stamp and failed when it read back another one. The app's worker runs up to 5 tasks at once and the guide stores one task per discussion, so parallel tasks overwrote each other's stamp and reported `publicReads pluginFailed`. Each such failure used one of 5 attempts, so a larger import could end with failed tasks although nothing was wrong. Now any stamp that is newer than the call counts, and a cache that can't be written still fails. The consumer test found it, and `stats-cache.test.ts` covers it.

## Public API

| Subpath | Names |
| --- | --- |
| `@vitnode/api/server-context` | `withServerContext(config, work, { cacheClient?, closeDatabase? })`, `ServerContext`, `ServerContextRequestError` |
| `@vitnode/api/lib/close-database` | `closeDatabase(database, { timeout? })` |
| `@vitnode/api/content/server` | `resolveContentAttachmentNode(c, tx, fileId)`, `bindContentAttachment(c, tx, target, fileId)`, `setContentHistoricalAttribution(c, tx, target, attribution)`, `runContentHistoricalMaintenance(c, items)`, `dispatchContentHistoricalMaintenance(c, items, { tx? })`, `contentHistoricalMaintenanceTasks(c, taskIds)`, `findContentModel`, `CONTENT_SYSTEM_ACTOR`, and the types `ContentHistoricalState`, `ContentHistoricalCreateOptions`, `ContentHistoricalOutcome`, `ContentHistoricalMaintenance`, `ContentMaintenanceHandler` |
| `@vitnode/api/content` | `ContentHistoricalStateError`, `CONTENT_HISTORICAL_STATE_CODES`, `contentIdKey`, `parseContentIdOf` |
| `@vitnode/api/lib/plugin` | `buildApiPlugin({ contentMaintenance })` |
| Model services | `model.editorialService(c, { pluginId }).createHistorical(values, { actor, state, tx? })`; `model.service(c).createHistorical` for types without `editorial` |
| `@vitnode/forum/database/topics`, `/comments` | `topicContent`, `commentContent` |

Full signatures are in `progress.md` and in the docs page `content-engine/historical-content-api.mdx`.

## Files changed by job 09

| File | Change |
| --- | --- |
| `plugins/forum/src/api/lib/stats-cache.ts` | The fix, in `expireForumStats` only. The user's edits in this file are untouched |
| `plugins/forum/src/api/lib/stats-cache.test.ts` | One test: parallel calls, and a cache that can't be written |
| `packages/api/src/content/server/historical-maintenance.test.ts` (new) | 16 tests |
| `packages/api/src/lib/reactions/reputation.test.ts` (new) | 2 tests |
| `packages/api/src/modules/queue/lib/process-queue-tasks.test.ts` | One test: a stale claim |
| `packages/api/src/tests/historical-import.ts`, `memory-db.ts`, `packages/api/vitest.config.ts` | Test helpers of job 05: an app next to the script, a real search table, `sum`, `excluded`, `in (select ...)` |
| `apps/web/src/tests/historical-import.test.ts` and `historical-import/` (new) | The consumer, 6 tests |
| `plans/core-migration/RESULTS.md`, `progress.md` | This report and the handoff |

The files of jobs 01 to 08 are listed in `progress.md`.

## Checks

| Check | Result |
| --- | --- |
| `bun run build:plugins` | passed, 12 tasks |
| `turbo typecheck` | passed, 24 tasks |
| `bun run build`, docs included | passed |
| `bun run build:cloudflare`, `bun run check:cloudflare` in `apps/web` | passed. The second is a dry run |
| `turbo lint`, `bun run format:check` | passed, 0 warnings |
| `bun run knip` | passed |
| `bun run test`, once, on the final code | passed: API 7653, Core 5296, Forum 132, Blog 47, web 56, create-vitnode-app 141 |
| Bundle search | No bootstrap, import or database code in the client. Only docs pages name the functions |
| Diff scan of the working tree | No source-specific names, secrets, generated files, migrations or manifest changes |
| 14 deliberate breaks in a scratch copy | each made a new test fail |
| The consumer by hand on Bun | same results as on Node |

Failures on the way were in the new tests themselves, apart from the defect above. No check failed because of the user's unrelated edits.

**Deviation:** `bun run lint:fix` wasn't run, because it rewrites files with other people's edits. The read-only checks passed and only owned files were formatted.

`apps/web/.output` now holds the Cloudflare build. Run `bun run build` before `bun run start`.

## Ready for a local consumer trial

- Topics and replies with original dates, hidden and closed states, guest names and confirmed private files, in the caller's transaction.
- Rollback, retry and repeated runs without duplicates.
- Work that survives the script, is done by the app, and is never called complete because of an older search rebuild.
- The guide's code, as printed.

## Blocked

- **Installing it from npm.** The checkout still says `2.0.0-canary.18`, so a version number can't tell the packages apart. A release is needed first.

## Not verified

- **PostgreSQL:** row locks between two importers, `FOR UPDATE SKIP LOCKED`, sequences, the generated search vector, partial unique indexes, deadlocks and pool size. The forum's own statistics per forum use SQL the in-memory database can't run; only the counts per topic were checked.
- **Processes:** the consumer's processes ran one after another on a saved in-memory database. A worker killed in the middle of a task was only simulated through its expired lease.
- **Services:** Redis, a page cache in Redis, Elasticsearch, S3 and Supabase private files. Files were stored with the Local adapter.
- **Runtimes:** Node 26 and Bun 1.5 only. Node 22 and 24 aren't installed here. The Worker was built, not run.
- **Browser:** no page was opened, since this queue may not start a server.
- **Size:** bundles weren't compared with an older build.

## Unsupported

Localized content types; unpublished records that keep an old publication date; placeholders of deleted replies; old revisions; dates of tags; changing an imported record without moving `updatedAt`. Follows, polls and reactions are the host's to write.

## What the next pilot can use

Read from the code, not run.

| Need | State |
| --- | --- |
| bcrypt | `PasswordModel.verifyPassword` accepts `$2a$`, `$2b$` and `$2y$` with cost 10 or 11, and sign-in then saves scrypt. Other costs, and passwords over 72 bytes, are refused: those members have to reset |
| Email collisions | `canonicalizeEmail` and `emailAliases` are exported. `signUp` answers 409 for a taken address or name. Finding collisions inside the source is host work |
| Creating accounts | `signUp` takes a stored hash and an `inTransaction` callback, but opens its own transaction, stores today as the join date and emits `user.created`. There is no quiet or backdated variant: host work |
| Account holds | `insertAccountHold(tx, ...)` is meant for imports. The caller finishes the session clean-up |
| Sanctions | `applySystemAccountSanction` and `applySystemRoleSanction` take `tx` and a `requestKey`, and are safe to repeat |
| Steam | `core_users_sso` is unique per provider and account, and per member and provider. There is no import helper: host work |
| Create or reply rights | `create` and `comment` are separate rules per forum. Deciding is exported from `content/server`; writing rules is only the AdminCP route or an internal function |
| Names and files | Ready, see above |

The first six are reached through deep subpaths of `@vitnode/api`, which can change between canary versions.

## Remaining work

- **This repository:** review and commit; release; a trial on a real PostgreSQL; Node 22 and 24; a screenshot of an imported topic. Optional: a quiet account import and an exported way to write access rules.
- **The migrator:** reading the source, mapping of ids, members, roles and forums, operator decisions, its own tables and migration, checkpoints and the report. Check the exports below before it writes anything.

## Smallest next pilot

One empty PostgreSQL database and one host app made from the packed packages, all disposable:

1. Run the migrations, create one forum, two members and a role that may download.
2. Run the guide's script with invented data, then kill it once after the commit.
3. Start two importers for the same discussion. Expect one `imported` and one `known`.
4. Start the app with cron, wait for `open: 0`, and search for the topic.
5. Open the topic and the file as a guest, a member and the permitted role. Edit the topic.

Only when that passes, repeat it with a small sample of real records in a copy.

## Release handoff

- **Together:** `@vitnode/api` and `@vitnode/forum` have the changes. `@vitnode/core`, `@vitnode/blog` and the adapters pin `@vitnode/api` through `workspace:*`, so release the whole set through the release workflow, never single folders.
- **Order:** deploy the app with this version, keep its cron running, then import. An older app has no handler for the maintenance task.
- **No** migration, environment variable or dependency was added by these jobs.
- **Checking an installation:** test the exports, not the version. This ran against the built packages:

```js
const wanted = {
  "@vitnode/api/content": ["ContentHistoricalStateError", "parseContentIdOf"],
  "@vitnode/api/content/server": [
    "bindContentAttachment",
    "contentHistoricalMaintenanceTasks",
    "dispatchContentHistoricalMaintenance",
    "resolveContentAttachmentNode",
    "setContentHistoricalAttribution",
  ],
  "@vitnode/api/lib/close-database": ["closeDatabase"],
  "@vitnode/api/server-context": ["withServerContext"],
  "@vitnode/forum/api/lib/stats-cache": ["expireForumStats"],
};
for (const [path, names] of Object.entries(wanted)) {
  const module = await import(path);
  const missing = names.filter(name => !(name in module));
  if (missing.length > 0) throw new Error(`${path} lacks ${missing.join(", ")}`);
}
const { forumApiPlugin } = await import("@vitnode/forum/config.api");
if (!forumApiPlugin().contentMaintenance?.length) {
  throw new Error("This forum doesn't refresh its counts after an import.");
}
```

`createHistorical` is a method of the services. Check it on `topicContent.editorialService(c, { pluginId })` inside `withServerContext`, or let the type checker do it.

# Core migration progress

## Job 01: Align attachment access and metadata

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed)

### Changed files

- `packages/api/src/content/access/server/files.ts`: shared permission decision, document redaction
- `packages/api/src/content/access/server/download-route.ts`: uses the shared decision
- `packages/api/src/content/server/provenance.ts`: `resolveContentAttachmentNode`, file check shared with `bindContentAttachment`
- `packages/api/src/content/server/index.ts`: exports
- `packages/api/src/content/server/file-documents.ts`: `audio` added to `UPLOAD_NODE_TYPES`, now the only copy of that list
- `packages/api/src/lib/editor-file-references.ts`: JSDoc only
- `apps/web/content/docs/content-engine/access-attachments.mdx`: one sentence, `Download attachments` also covers audio and video

None of these had earlier uncommitted edits. `packages/api/dist` was rebuilt (ignored by git).

### New exports

From `@vitnode/api/content/server`:

```ts
resolveContentAttachmentNode(
  c: Context,
  tx: ContentDatabase,
  fileId: number,
): Promise<ContentAttachmentNodeResult>;

type ContentAttachmentNodeResult =
  | { code: ContentAttachmentRefusalCode; status: "refused" }
  | { node: ContentAttachmentNode; status: "ready" };

interface ContentAttachmentNode extends RichTextNode {
  attrs: { fileId: number; mimeType: null | string; name: string; size: number; src: null };
  type: "attachment";
}
// ContentAttachmentRefusalCode: the values of CONTENT_PROVENANCE_CODES
// fileMissing, fileNotPrivate and privateStorageUnavailable
```

Internal, in `content/access/server/files.ts`: `contentFileAccessAction(storedMimeType): "downloadAttachments" | "read"`. No existing signature changed.

### Behavior

The stored MIME type decides, for documents, file fields and the download route alike. `image/*` needs `read`; everything else, unknown types included, also needs `downloadAttachments`. Observed with a member who may only read and a VIP who may also download, on a reply that names each file:

| Case | Reader without download | Route | Reader with download | Route |
| --- | --- | --- | --- | --- |
| Real image, in an `image` or `attachment` node | shown, record URL | 200 | shown, record URL | 200 |
| Audio or video in its own node | restricted | 403 | shown, record URL | 200 |
| PDF, or unknown MIME, in an `image` node | restricted | 403 | node type kept, record URL | 200 |
| File id without a `core_files` row | restricted | 404 | deleted placeholder, `src: null` | 404 |
| Private file of another member, not confirmed | restricted | 404 | **node still shown, link answers 404** | 404 |
| `fileId: [n]` (the route's SQL matches it) | restricted | 403 | stored attributes kept | 200 |
| Deleted attachment that kept its name | placeholder without the name | - | placeholder with the name | - |
| External image, YouTube | shown | - | shown | - |

- A guest who can't read the record gets 404 as before (existing test).
- Restricted keeps the existing shape: an `attachment` node with `restricted: true` and every other attribute `null`.
- **Visible change:** videos used to show to everyone who could read. They now need the download right, as the route already required.
- A plugin's own node type with a denied `attrs.fileId` keeps its content and loses its attributes.
- `variants` and `placeholder` in a stored upload node are always dropped. Before, a document without any file id kept them.
- A record whose rules can't be resolved counts as closed. Before, it counted as open.
- `/{id}/edit` returns the stored document, not this projection, so an author can't save a redacted copy over the original.

### Recipe for job 08

1. In the transaction that writes the content, call `resolveContentAttachmentNode(c, tx, fileId)` with the **target** `core_files` id.
2. `refused`: leave the node out and report `code`. No document then names the file.
3. `ready`: put `node` in the document as it is. `attrs.fileId` is what a descriptor calls `id`. Don't fill in `src`.
4. Create the record, then call `bindContentAttachment` in the same transaction. Let an error or a `conflict` roll the document back with it (throw on `conflict`, or use a savepoint). The current guide catches the error and keeps the reference.
5. Public reads replace `src` with the record's download route. The stored node has no address, so rendering the raw document shows no link.

The helper covers private files and the `attachment` node only. It doesn't check who may use the file or that the stored object can be read. The name is `core_files.name` unchanged, so the program that registers the file has to choose a safe one.

### Checks

| Check | Result |
| --- | --- |
| Relevant Vitest files (access, files, file bindings, provenance, public reads, previews, delivery, search) | 49 files, 753 tests passed. `variants` handling changed slightly afterwards |
| `bun run test:unit` in `packages/api`, final code | 429 files, 7518 tests passed |
| `vitest run` in `plugins/forum`, `plugins/blog` | 131 and 47 passed |
| `bun run typecheck` in `packages/api`; `tsc --noEmit` in `plugins/forum` | passed |
| Type-aware Oxlint and Oxfmt check on the six changed `.ts` files | passed |
| `turbo build:plugins --filter=@vitnode/api` | passed; the new export loads from `dist` |
| Throwaway probe outside the repository (in-memory database, real projection and route) | produced the table above, and the helper's `ready`, `fileNotPrivate` and `fileMissing` results |

Not run: integration tests, the full `bun run test`, repository lint and production build (job 09), a browser, the rendered docs page, a real database or storage adapter.

### Open for later jobs

- **Known gap:** the projection doesn't repeat the route's uploader and confirmation check. For a private file that is neither the author's, nor staff's, nor confirmed, a reader who passes the MIME rule still sees the name stored in the document, a link that answers 404 and, for an image, its ThumbHash. A file field would show the stored name and size. Member and AdminCP writes already refuse such files, and the recipe avoids them. Closing it needs batched owner, staff and binding reads on every public page.
- **Job 05:** no regression tests were added. Cover the table above, one batch mixing allowed and denied records, one file named by two parents, file fields next to rich text, a public image with variants, a move to a restricted forum, a missing record, `resolveContentAttachmentNode` (also `privateStorageUnavailable`, not exercised here) and the whole recipe through the editorial service with a rollback.
- **Next job (02):** nothing here blocks it. `resolveContentAttachmentNode` and `bindContentAttachment` read `core` and `storage` from `c`, so a script context has to supply both.

## Job 02: Run server services from a standalone script

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed)

### Changed files

All in `packages/api/src`.

- New `server-context.ts`: the public entry
- New `lib/server-services.ts`: the registries and models that `globalMiddleware` used to build inline. The validation block was moved unchanged
- New `lib/api-plugins.ts`: core plus the config's plugins, the content module check and the widget registry, shared with `VitNodeAPI`
- New `lib/close-database.ts`: closes either driver; `cloudflare/database.ts` uses it too
- `config.ts`, `middlewares/global.middleware.ts`: use the shared code, same order as before
- `lib/request-scope.ts`, `lib/logger-middleware.ts`, `models/i18n.ts`: work without a request
- `modules/queue/lib/process-queue-tasks.ts`: `processQueueTasksByIds` does nothing in a script. This file already had someone else's edit (`CONTENT_TRANSLATE_QUEUE`), which is untouched
- `lib/cache-client.ts`, `page-cache/store.server.ts`, `blocks/registry.ts`, `cloudflare/database.ts`: helpers to wait, close and scope per context
- `content/server/language-resolver.ts`, `content/server/preview-secret.ts`, `lib/server-secret.ts`: memos that were one per process are now one per installation or database. Otherwise a second context got the first one's secrets

### New exports

```ts
// @vitnode/api/server-context
withServerContext<T>(
  config: VitNodeApiConfig,
  work: (c: ServerContext) => Promise<T> | T,
  options?: ServerContextOptions,
): Promise<T>;
interface ServerContextOptions { cacheClient?: CacheClient | null; closeDatabase?: boolean }
class ServerContext extends Context<EnvVitNode> {}   // created by withServerContext only
class ServerContextRequestError extends Error {}

// @vitnode/api/lib/close-database
closeDatabase(database: object, options?: { timeout?: number }): Promise<void>;   // seconds, 5
```

Reachable through the `./*` export but internal: `createServerServices`, `prepareApiPlugins`, `requestOf`, `hasNoRequest`, `NO_REQUEST`, `waitForCacheClient`, `closeCacheClient`, `scopePageCacheStore`, `setBlockRegistryScope`, `isScopedDatabase`. No existing signature changed.

### How a consumer uses it

```ts
import { CONTENT_SYSTEM_ACTOR, findContentModel } from "@vitnode/api/content/server";
import { withServerContext } from "@vitnode/api/server-context";
import { commentContent } from "@vitnode/forum/database/comments";
import { topicContent } from "@vitnode/forum/database/topics";

const ids = await withServerContext(config, async c => {
  const pluginId = findContentModel(c.get("core").contentModels, topicContent.definition.id)?.pluginId;
  if (!pluginId) throw new Error("The forum is not installed.");
  const topics = topicContent.editorialService?.(c, { pluginId });
  const comments = commentContent.editorialService?.(c, { pluginId });
  if (!topics || !comments) throw new Error("No editorial service.");

  return await c.get("db").transaction(async tx => {
    const actor = CONTENT_SYSTEM_ACTOR;
    const topic = await topics.create({ title, body, forum }, { actor, tx });
    const reply = await comments.create({ body, topic: topic.row.id }, { actor, tx });

    return { commentId: reply.row.id, topicId: topic.row.id };
  });
}, { closeDatabase: true });
```

### Behavior and decisions

- `c` is a real Hono `Context` subclass, so existing services accept it without casts. `c.req`, `c.res`, `c.header`, `c.json` and the other request or response members throw `ServerContextRequestError`; so do cookies and `SessionModel`.
- `user`, `admin` and `suspension` are `null`, `plugin` is unset. Nothing is granted. The writer passes `CONTENT_SYSTEM_ACTOR`; for audit entries use `withAuditContext` with `AUDIT_SYSTEM_ACTOR`.
- It starts no listener, cron, cron registration, queue worker or Redis realtime bridge. Dispatched tasks stay `pending` for the running app, including emails, notifications and translations that a request would run right away.
- Log entries from a script have method `SCRIPT`, path `script` and status `0`.
- **Ownership:** the context closes the Redis client it opened from `redis` (or from `REDIS_URL` for `pageCache`) and every `scopedDatabase` client. An injected `cacheClient` stays open. The config's `dbProvider` stays open unless `closeDatabase: true`.
- **Order:** work passed to `waitUntil` finishes, then resources close in reverse order, once each, also when the start fails. A failed close is logged and never replaces the callback's error or result.
- Redis gets 5 seconds to become ready. After that the script warns and goes on without it, like the API.
- Contexts may run at the same time. Each has its own registries, widget registry, page cache store and scoped clients.

### Limits

- On Node, an open postgres.js pool keeps the process running (seen: still alive after 4 s). Pass `closeDatabase: true` on the last call. With `Bun.SQL` the process ended either way.
- Adapters have no close method. A Nodemailer pool that sent mail, or another adapter with open sockets, is the caller's to close.
- Settings, roles and languages are read once per context. Use one context per batch (job 07).
- Without `redis`, the running app may show old cached values for up to 15 seconds. A page cache kept in the web app's memory isn't invalidated at all.
- Realtime messages reach nobody from a separate process. Called inside a running API process, they go out as usual.
- Writes still cause events, notifications, search indexing and translation tasks. Quieting them is job 04.
- `{plugin}/content` is looked up from the working directory unless `contentModules` is set, as in the standalone API.
- Not for Cloudflare Workers; it throws there. `SIGINT` isn't handled.

### Checks

| Check | Result |
| --- | --- |
| `bun run test:unit` in `packages/api` | 429 files, 7518 tests passed. Only comments changed afterwards |
| Integration project in `packages/api` (local builds, no services) | 8 files, 52 tests passed |
| `vitest run` in `plugins/forum`, `plugins/blog` | 131 and 47 passed |
| `tsc --noEmit` in `packages/api`, `plugins/forum`, `plugins/blog` | passed |
| Type-aware Oxlint and Oxfmt check on the 17 changed files | passed |
| `turbo build:plugins --filter=@vitnode/api` | passed |
| Type check of a consumer outside the repository against the built package | passed |
| Throwaway probe in that consumer, on Node 26 and Bun 1.5 | 25 and 27 checks passed, both processes ended by themselves |

The probe used an in-memory database (with a stand-in for `nextval`) and small fake Redis and PostgreSQL servers on localhost. It covered the recipe above and its rollback, refusal of request members, one Redis connection opened and closed on success, failure and partial start, an injected client, unreachable Redis (5 s), two contexts at once, a failed close, `postgres-js` on both runtimes and `bun-sql` on Bun, a stored but unrun queue task, no cron start, and one request through `VitNodeAPI`. Separately: the languages check stops a start, and two databases get two preview secrets.

`VitNodeAPI` doesn't import `server-context.ts`. Not run: the full `bun run test`, repository lint, production and Cloudflare builds (job 09), a real database, Redis, storage or search server.

### Open for later jobs

- **Job 05:** no regression tests were added. Cover the probe's cases; put anything that asserts process-wide state in the `ISOLATED` list. `src/tests/memory-db.ts` can't evaluate the `nextval` query of a forum topic create, so tests need a stand-in. Not exercised: an attachment through a script's `c.get("storage")`, a Redis connection lost while closing, background work that never ends (the context waits for it), and a `scopedDatabase` used after its context ended.
- **Job 08:** document `closeDatabase`, one context per batch and the limits above. No MDX page was changed.
- **Job 09:** repeat the consumer check against the packed package, on Node 22 and 24 too, and run `check:cloudflare`, because `global.middleware.ts` and `cloudflare/database.ts` changed.
- **Next job (03):** nothing here blocks it. Writes take `tx` and `actor` as in the recipe.

## Job 03: Preserve historical dates and moderation state

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed)

### Changed files

All in `packages/api/src/content`.

- New `server/historical-state.ts`: the input types, the checks and the column values
- `server/service.ts`, `server/editorial-service.ts`: `createHistorical` on both services. `create` shares its body (`createRecord`) and keeps its behavior
- `server/insert-record.ts`: optional internal `systemValues`, written in the same `INSERT` as the fields
- `const.ts`, `errors.ts`, `index.ts`, `server/index.ts`: codes, error, exports
- `server/file-reference-http-errors.test.ts`, `server/search-sync.test.ts`: one line each, because their typed fake service needs the new method

`index.ts` in `server/` already had job 01's edit, which is untouched. No table, migration, database default or route changed. `packages/api/dist` was rebuilt.

### New exports

```ts
// on model.editorialService(c, { pluginId })
createHistorical(values: ContentCreateInput<T>, options: ContentHistoricalCreateOptions): Promise<ContentEditorialOutcome<T>>;
// on model.service(c), for content types without `editorial`
createHistorical(values: ContentCreateInput<T>, options: ContentHistoricalCreateOptions): Promise<ContentSelect<T>>;

// types from @vitnode/api/content/server
interface ContentHistoricalCreateOptions { actor: ContentActor; state: ContentHistoricalState; tx?: ContentDatabase }
interface ContentHistoricalState {
  createdAt: Date;
  updatedAt?: Date | null;
  publishedAt?: Date | null;
  hidden?: (ContentHistoricalAction & { reason?: null | string }) | null;
  closed?: ContentHistoricalAction | null;
}
interface ContentHistoricalAction { at: Date; by: null | number }

// from @vitnode/api/content
class ContentHistoricalStateError extends ContentEngineError { code: ContentHistoricalStateCode; field: null | string }
CONTENT_HISTORICAL_STATE_CODES   // dateInFuture, stateConflict, stateInvalid, unsupported, userMissing
```

`createHistorical` is a required member of `ContentServiceBase` and `ContentEditorialServiceBase`. Code that builds a complete typed fake of either service has to add it.

### Contract

Leaving a key out means the same as `null`: it didn't happen, or isn't known.

| Key | Needs | Omitted or `null` | Stored | Refused |
| --- | --- | --- | --- | --- |
| `createdAt` | - | not allowed | `createdAt` | no value. The import time is never used instead |
| `updatedAt` | - | counts as never edited: `publishedAt`, or `createdAt` for a draft | `updatedAt` | before `createdAt` |
| `publishedAt` | `publication` | a draft | `publishedAt`, `status: "published"` | before `createdAt` |
| `hidden` | `visibility` | visible | `hiddenAt`, `hiddenBy`, `hiddenReason` (trimmed, at most 500 characters) | `at` before `createdAt` |
| `closed` | `close` | open | `closedAt`, `closedBy` | no `publishedAt`, or `at` before it |
| `hidden.by`, `closed.by` | - | `null` is an unknown person. The key itself is required | the `core_users` id, locked until the commit | an id that doesn't exist (`userMissing`) |

- **Values:** `Date` objects only. A `Date` is one moment, bound as UTC, in milliseconds. Convert the source's local time first; microseconds are lost. Strings, invalid dates, years before 1, unknown keys and any future date are refused.
- **Unknown times:** a record can't be hidden or closed without a time. The caller decides on one and reports it. A source's `0` becomes 1970: refused as "earlier than `createdAt`", except in `createdAt` itself, which the caller has to check.
- **Unknown person:** only moderators can undo the hide or the close. With the author's own id, the author can too.
- **Independent dates:** an edit may be older than `publishedAt`, and a hide older than it. A hide or a close never moves `updatedAt`. A reply isn't compared with its topic, and the services don't refuse replies in a closed topic.
- **Error order:** the state is checked before any query, then `values`, then the named members, then placement and files, all before the `INSERT`. After a `ContentHistoricalStateError` the caller's transaction is still usable.

### Behavior and decisions

- One `INSERT` holds everything, so no later statement triggers `$onUpdate`. The record has version 1, one `create` revision with the final state, and one `content.created` audit entry.
- The revision and the audit entry have the real time and the given `actor`. The audit metadata has `historical: true` and the dates and member ids, never the hide reason.
- Slugs, containers, thread placement, files, tags and strict input validation use the same code as `create`. A public historical record reserves its delivery address at once. A hidden one only checks it, and reserves it when it is unhidden.
- Attributions and attachment bindings written afterwards in the transaction leave the dates alone.
- The first ordinary edit sets `updatedAt` to now. Saving unchanged content still writes nothing.
- It never updates, so a retry can't overwrite a later edit. A second call creates a second record: the caller's own mapping decides.
- `unsupported` covers localized content types (also when only the base row is meant), `service(c).createHistorical` on an editorial type, and a state the type has no option for.
- No request reaches it. Routes still parse the strict schemas and call `create`, which ignores a stray `state`.

### Checks

| Check | Result |
| --- | --- |
| `bun run test:unit` in `packages/api`, final code | 429 files, 7518 tests passed |
| `vitest run` in `plugins/forum`, `plugins/blog` | 131 and 47 passed |
| `tsc --noEmit` in `packages/api`, `plugins/forum`, `plugins/blog` | passed. The first run failed on the two typed fakes above |
| Type-aware Oxlint and Oxfmt check on the 10 changed files | passed, after one lint fix |
| `turbo build:plugins --filter=@vitnode/api` | passed |
| Throwaway probe outside the repository: built packages, real forum models, fixed clock, in-memory database with a stand-in for `nextval` | 7 tests passed |

The probe covered a published and edited topic, a hidden guest reply with a bound private file, a closed topic with a reply, rollback of content, revision, audit and slug history, 20 refusals in one transaction that then still worked, the plain service, a draft published later, an ordinary edit and an unhide, ordinary `create` with stray options, and public create requests with `createdAt`, `closedAt`, `state` or `historical` (all 400). For the AdminCP only the schema its create route parses was checked, not the route.

Not run: integration tests, the full `bun run test`, repository lint, production builds (job 09), a real database.

### Open for later jobs

- **Job 04, first thing:** a historical record with a `publishedAt` still stores the first-publication notification intent, as `publish` does, because this job may not change that policy. The call is in `createRecord` of both services. Until job 04 removes it, an import can notify followers.
- **Job 04:** the services run no commit effects. The outcome has `operation: "create"` and `publicState`, so `contentEditorialEffects` would emit `created` but not `published`. No `closed` entry is written to the topic's activity timeline, since an ordinary close writes that from its event.
- **Job 05:** no regression tests were added. Cover the contract table and the probe's cases, the AdminCP create route, and concurrency on a real lock if a seam allows it.
- **Job 08:** document the table above. The guide's example still uses `create` and `publish`, which store the import time.
- **Not supported:** a withdrawn record (`draft` with an old `publishedAt`), a deleted reply's placeholder (`deletedAt`), historical revisions, dates of tags and other collections, translations, and changing an imported body later without moving `updatedAt` (for example to rewrite links to posts imported afterwards).
- A reply's "edited" mark counts revisions, so an imported `updatedAt` shows it on topics only.
- **Next job (04):** nothing here blocks it.

## Job 04: Import content without sending live notifications

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed)

Job 03's open item was real: `createRecord` of both services stored the first-publication intent for a historical record with a `publishedAt`. It no longer does.

### Changed files

All in `packages/api/src`.

- New `content/server/historical-effects.ts`: what a historical create stores for later edits, and the description of the work that is left
- `content/server/service.ts`, `content/server/editorial-service.ts`: no notification intent, new return type of `createHistorical`
- `content/server/historical-state.ts`: refuses a content type that no installed plugin registers
- `content/server/mentions.ts`, `lib/mentions/sync.ts`, `models/mentions/users.ts`: the mention baseline, read and written in the caller's transaction
- `content/server/activity.ts`: `recordContentActivity` accepts an optional `createdAt`
- `content/server/index.ts`: type exports

No table, migration, route, event, queue task or plugin changed. `packages/api/dist` was rebuilt.

### New and changed exports

```ts
// Changed since job 03: both services return this instead of the outcome or the row
createHistorical(values, options): Promise<ContentHistoricalOutcome<T>>;

// types from @vitnode/api/content/server
interface ContentHistoricalOutcome<T> {
  maintenance: ContentHistoricalMaintenance;
  revisionId: null | number;          // null without `editorial`
  row: ContentSelect<T>;
}
interface ContentHistoricalMaintenance {
  contentTypeId: string;
  itemId: string;                     // the id as text, for every id strategy
  pluginId: string;
  v: 1;
  work: ContentHistoricalWork[];      // may be empty
}
type ContentHistoricalWork = "publicReads" | "search";

recordContentActivity(c, { ..., createdAt?: Date })
```

Internal: `recordContentHistoricalEffects`, `recordContentMentionBaseline`, `recordMentionBaseline`, `loadMentionedUsers(c, ids, database?)`, `resolveContentHistoricalState(c, definition, state)`.

`ContentHistoricalOutcome` isn't a `ContentEditorialOutcome`, so passing it to `contentEditorialEffects` is a type error, and does nothing at runtime.

### Every effect

The quiet path is the method itself. There is no flag, and nothing on the event bus is muted. "Ordinary path" is what still runs for `create`, `publish` and edits.

| Effect | Owner, and when it runs | Historical create | Recovered by | Ordinary path |
| --- | --- | --- | --- | --- |
| Validation, thread and container placement, file checks, slug and address, revision, audit | services, in the transaction | unchanged | - | same code |
| Attribution, attachment binding | `provenance.ts`, in the caller's transaction | unchanged, conflicts included | - | same functions |
| First-publication notifications (inbox, push, email; followers, thread authors) | `notifications/intents.ts`, queue task stored in the transaction | not stored | never | `publish`; a public create |
| Mentions | `emitContentEvent` → `content-mentions` task → `syncMentions` | baseline rows in `core_mentions`, `notified: false`, in the transaction | - | next edit of the text, unhide or publish |
| "Closed" entry of the topic timeline | `emitContentEvent`, after the commit | written in the transaction, dated `closed.at` | - | `closed` event |
| Automatic follow | `public-write-service.ts`, member replies only | never reached | never | member reply |
| Approval queue and its notifications | `public-write-service.ts` | never reached | never | member write |
| `created` and `published` events, and every listener | `editorial-effects.ts`, `write-effects.ts`, after the commit | not emitted | see the listeners | effects helpers |
| Delivery events for a new address | `delivery-effects.ts` | not emitted; the address is reserved | never | effects helpers |
| AI translation | `auto-translate-on-write.ts` | not queued | on demand, when a reader asks | effects helpers |
| Live refresh of open lists and threads | `refresh/publish.ts` | not sent | the next read | effects helpers |
| Cached pages, lists, sitemaps, public API reads | `page-cache.ts` | not expired | `publicReads` | effects helpers |
| `content.revalidateOrigins` | `revalidate-bridge.ts`, called by some write paths | not told | `publicReads` | those paths |
| Search document | `search-sync.ts` | not written | `search` | effects helpers |

Listeners of the first-party plugins:

| Listener | Historical create | Class |
| --- | --- | --- |
| Forum statistics (`forumStatsEventListeners`) | not run, up to 300 s old | deferred: part of `publicReads`, through the forum's `invalidateForumStats` |
| Forum open feeds (`forumFeedLiveEventListeners`) | not run | never: it is a live message |
| Forum poll hold on publish | not run | nothing to do, `createHistorical` creates no poll |
| Forum solution and poll refresh | not run | only react to later changes |
| Blog's older `blog.*` events | not run | never |

A third-party plugin that derives data from `created` or `published` doesn't hear about historical records. It needs its own rebuild.

### Behavior and decisions

- **Baseline:** every record with a `publishedAt`, hidden ones included, stores the members it mentions with the same parser, author exclusion, limit and existence check as the sync. It reads in the caller's transaction, so members created there are found. Import members first: a mention of somebody who doesn't exist yet isn't stored, and the first edit after they arrive would notify them.
- **Afterwards:** saving the same text, unhiding or republishing notifies nobody. A new mention notifies that member under the ordinary role policy. Baseline rows don't use up the role's limit.
- **Drafts:** a historical draft stores no mentions. Its first ordinary publication is new activity and notifies followers and mentioned members, as for any draft.
- **Small change to the live sync:** when a member mentioned in a text without an author edits it, their mention is kept if nobody was notified about it. Before, it was removed, and the next editor's save announced it as new. Mentions that did notify behave as before.
- **Unregistered type:** `createHistorical` refuses it with `unsupported`, before any query. The baseline and the maintenance are stored under the registering plugin.
- **No distinct event** was needed.
- **Privacy on a live site:** no isolated target is needed for creates. Until `publicReads` is done, caches can only lack the new record. A hidden record was never public, so it has no `publicReads`. Two conditions: attribute a guest's record and bind its files in the transaction that creates it, and call `contentHistoricalAttributionEffects` at once, not deferred, when a name on an already public record changes.

### For job 06

- `maintenance` is plain JSON with ids only, about 120 bytes. Store it in the transaction with the record; don't keep `row`.
- It names a record, not its state. Read the record again: it may have been edited, hidden or deleted since. `publicReads` is based on the state at the create; a later hide or unhide expires caches by itself.
- Don't emit `created` or `published` to do the work.
- Prefer a rebuild or `SearchModel.bulkIndex` for `search`. `SearchModel.index` counts each new comment as fresh activity in its topic's popularity.
- The `search-drift` cron won't repair this. It compares the engine with `core_search_index`, and the record is in neither.

### Checks

| Check | Result |
| --- | --- |
| `bun run test:unit` in `packages/api`, final code | 429 files, 7518 tests passed |
| `vitest run` in `plugins/forum`, `plugins/blog` | 131 and 47 passed |
| `tsc --noEmit` in `packages/api`, `plugins/forum`, `plugins/blog` | passed |
| Type-aware Oxlint and Oxfmt check on the nine changed files | passed, after removing two needless type assertions |
| `turbo build:plugins --filter=@vitnode/api` | passed |
| Type check of a consumer outside the repository, including the refused `contentEditorialEffects` call | passed |
| Throwaway probe outside the repository, built packages, real Forum plugin in `withServerContext` | 34 checks passed, after fixes to the probe itself |

The probe used the in-memory database, a spy as events adapter, and fakes for `notifications.publish`, realtime and storage. It ran the real `content-mentions` and `content-notifications` handlers. It covered:

- A closed topic, a guest reply with attribution and a private file, a hidden reply and a draft in one transaction: no event, queue task, notification, broadcast, follow or search document; the expected baseline, timeline entry, revisions and audit entries.
- A failure at the end of that transaction left no content, mention, timeline, revision, audit, slug or queue row.
- The later writes listed above.
- An ordinary create and publish next to a historical create in the same context: only the live topic had events and tasks, and it notified its mention, forum follower and author follower once each.

Not run: integration tests, the full `bun run test`, repository lint, production and Cloudflare builds (job 09), a real database, real delivery.

### Open for later jobs

- **Job 05:** no regression tests were added. Cover the probe's cases and the changed live sync. The probe replaced three things `memory-db.ts` can't evaluate: `nextval`, the advisory lock, and the check for members being deleted. Overlap was tested only on one event loop, not with database locks.
- **Job 07:** the outcome's shape changed since job 03 (`outcome.version` and `outcome.publicState` are gone; `row.version` remains).
- **Job 08:** document the baseline rule for members, the drafts rule and the two privacy conditions.
- **Not covered:** custom mention targets of plugins have no public baseline helper, and an ordinary update of an imported record (for example to rewrite links) notifies like any edit.
- **Next job (05):** nothing here blocks it.

## Job 05: Test access, lifecycle, historical writes and mentions

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed). One defect found and fixed: job 01's known gap.

### Changed files

All in `packages/api`.

- Tests, extended: `src/content/access/server/files.test.ts` (7 new), `src/content/server/provenance.test.ts` (7 new)
- Tests, new: `src/content/server/historical-state.test.ts` (12), `src/content/server/historical-effects.test.ts` (9), `src/server-context.test.ts` (29). The last two are in the `ISOLATED` list of `vitest.config.ts`
- Test helpers, new: `src/tests/historical-import.ts` (a forum-like plugin opened with `withServerContext`), `src/tests/redis-server.ts` (a stand-in for Redis inside the test's process, on loopback)
- `src/tests/memory-db.ts`: evaluates `exists (select 1 from <table> where ...)`, so the check for members being deleted runs for real
- Production fix: new `src/content/access/server/file-origin.ts`; `src/content/access/server/{files,download-route}.ts`; `src/content/server/file-bindings.ts`

`packages/api/dist` was rebuilt. No table, migration, route or public export changed.

### Defect

A private file that is neither the author's, nor staff's, nor confirmed answered 404 on the route, while the record still showed its name, link and, for an image, its ThumbHash. File fields did the same with name and size. That breaks job 01's goal, so it is fixed.

- `findContentFileOrigins(c, model, named)` now holds the rule that only the download route had. The route and the projection both call it.
- `contentRecordHasConfirmedFile` became `contentConfirmedFilesOf(c, model, itemIds, fileIds)`, which reads a whole page at once. Both are internal.
- **Visible change:** such a file is shown as `restricted` to every reader, also to one who may download, in documents, in file fields and for `fileId: [n]`. Public files and types that members don't write are unaffected.
- **Cost:** a page with private files on a type that members write gets one more query for the authors, up to three for confirmations when some file is neither the author's nor staff's, and a cached staff check per such uploader. The number of queries doesn't grow with the page (tested with 1 and 20 records).

### Covered

| Area | Cases |
| --- | --- |
| Access | One document with an image, an image as an attachment, audio, video, a PDF and an unknown type posing as images, a missing file and an embed, all with forged name, size, link, `variants` and `placeholder`: projection and route compared for a reader with and without the download right. One file in two parents with different rules on one page, in order. An unconfirmed upload, then confirmed. A move to a restricted forum |
| Runtime | Services without a user, permission or session; refused request members; script log entries. No cron, queue run, email, WebSocket, timer or process-wide registry left. Redis and the database closed once, last first, after success, failure and a start stopped by colliding plugins. Repeated calls, page cache, injected client, no Redis, failing close, background work. Two contexts at once, two sets of secrets, an HTTP request beside a script |
| Dates | Topic, hidden reply and closed topic under a fixed clock; revision and audit time and actor; rollback; first edit and unhide; plain service and draft; 17 refused states in one transaction that still works; unsupported, localized and unregistered types; 8 stray inputs each through public and AdminCP create and update |
| Effects | Nothing at the event bus, queue, notifications, email, AI ledger, search and live lists, with an ordinary publish at the same time that reaches all of them but email. Mention baseline, later edits, unhide, republish, guest text edited by a mentioned member, first publication of a draft, rollback of 11 tables |
| Provenance | `resolveContentAttachmentNode` with every code; a failed confirmation takes the text with it; a member with an imported guest's name can't edit the post. Anonymous retries and the scope of a confirmation already had tests |

16 deliberate breaks of the production code in a scratch copy each made at least one of these tests fail.

### Checks

| Check | Result |
| --- | --- |
| `bun run test:unit` in `packages/api`, final code | 432 files, 7582 tests passed |
| `vitest run` in `plugins/forum`, `plugins/blog`, against the rebuilt package | 131 and 47 passed |
| `tsc --noEmit` in `packages/api`, `plugins/forum`, `plugins/blog` | passed |
| Type-aware Oxlint and Oxfmt on the 13 changed files | passed, after fixing the findings |
| `turbo build:plugins --filter=@vitnode/api` | passed |

Not run: integration tests, the full `bun run test`, repository lint, production and Cloudflare builds (job 09).

### Not proven by these tests

- **Database:** the in-memory database has no locks, sequences or generated columns, and its `now()` is the JavaScript clock. Locks on members and files, overlapping transactions, the `idPrefix` slug of forum topics and dates set by PostgreSQL itself are not covered.
- **Drivers:** closing was tested on a fake `$client.end`, not on postgres.js or `Bun.SQL`. Job 02's probe did that.
- **Real models:** the tests use a forum-like fixture. The forum plugin's own models and listeners were only covered by the earlier probes.
- **Delivery:** notifications are checked as stored events with their recipients. Email is only shown to stay silent, push isn't observed.
- An unreachable Redis is tested on the waiting function with fake timers, not as a whole script.

### For later jobs

- **Correction to job 03:** saving unchanged content writes nothing for plain fields only. Saving the same rich text counts as an edit: it adds a version and moves `updatedAt`. This is how the editor already worked.
- **Job 06, 07:** `withImportWorld` in `src/tests/historical-import.ts` gives a ready installation with spies, for a later test session.
- **Job 08:** the access page says when a file is served, not that an unconfirmed one shows as restricted. Add a sentence. Step 5 of job 01's recipe stays right.
- **Job 09:** run the consumer against a real forum configuration, and check that loopback sockets are allowed where the tests run.
- **Next job (06):** nothing here blocks it.

## Job 06: Make derived data rebuilds safe to retry

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed)

### Changed files

In `packages/api/src`:

- New `content/server/historical-maintenance.ts`: runs, dispatches and reports the work job 04 describes
- New `modules/content/tasks/content-historical-maintenance.task.ts`, registered in `modules/content/content.module.ts`; its name is in `content/const.ts`
- `content/server/search-indexer.ts`: `loadByIds`
- `content/server/page-cache.ts`: `expireContentReads`, taken out of `invalidateContentPages`, which behaves as before
- `modules/search/tasks/rebuild-index.task.ts`: `isSearchRebuildQueued`. The rebuild itself is unchanged
- `lib/plugin.ts`, `lib/server-services.ts`, `middlewares/global.middleware.ts`: the `contentMaintenance` registration
- `content/server/index.ts` (exports), `content/server/historical-effects.ts` (JSDoc)

In `plugins/forum/src`: `api/lib/stats-cache.ts`, `api/lib/events.ts`, `config.api.ts`.

Already edited before this job: `const.ts`, `index.ts`, `historical-effects.ts`, `server-services.ts`, `global.middleware.ts` (jobs 01 to 04) and the forum's `stats-cache.ts` (the user's cache version and `coverId`). Those hunks are untouched. `models/queue.ts`, `models/search.ts`, `search.schema.ts` and `process-queue-tasks.ts` needed no change. No table or migration. `dist` of the API and the forum was rebuilt.

### New exports

```ts
// @vitnode/api/content/server
runContentHistoricalMaintenance(
  c: Context,
  items: readonly ContentHistoricalMaintenance[],
): Promise<ContentHistoricalMaintenanceResult[]>;

dispatchContentHistoricalMaintenance(
  c: Context,
  items: readonly ContentHistoricalMaintenance[],
  options?: { tx?: ContentDatabase },
): Promise<ContentHistoricalMaintenanceDispatch[]>;      // one per 100 records

contentHistoricalMaintenanceTasks(
  c: Context,
  taskIds: readonly number[],
): Promise<ContentHistoricalMaintenanceTask[]>;

interface ContentHistoricalMaintenanceResult {
  code: ContentHistoricalMaintenanceCode | null;         // null when completed
  contentTypeId: string;
  itemId: string;
  status: "completed" | "failed" | "unresolved";
  work: "publicReads" | "search";
}
interface ContentHistoricalMaintenanceDispatch { items: ContentHistoricalMaintenance[]; status: "accepted"; taskId: number }
interface ContentHistoricalMaintenanceTask {
  error: null | string;                                  // type, work, code and ids
  status: "accepted" | "completed" | "failed" | "unresolved";
  taskId: number;
}

// buildApiPlugin({ contentMaintenance: ContentMaintenanceHandler[] })
interface ContentMaintenanceHandler {
  contentTypeIds: readonly string[];
  name: string;
  refresh: (c: Context, records: { contentTypeId: string; itemIds: readonly string[] }) => Promise<void>;
}

// @vitnode/forum/api/lib/stats-cache
expireForumStats(c: Context): Promise<void>;             // throws when it can't confirm the write
```

| Code | Status | Meaning |
| --- | --- | --- |
| `rebuildActive` | unresolved | A search rebuild that clears this collection is waiting or running |
| `recordChanging` | unresolved | The record changed during each of 3 passes |
| `documentMissing` | unresolved | The search table doesn't hold what was just written |
| `cacheUnreachable` | unresolved | This script doesn't share the app's caches |
| `searchFailed`, `documentRejected` | failed | The database or engine threw; the engine refused this document |
| `pluginFailed`, `cacheFailed`, `originFailed` | failed | A plugin's handler, a cache write or record read, or a revalidation origin |
| `targetUnknown` | failed | No such type or id, or a localized type |

Internal: `processContentHistoricalMaintenance`, `expireContentReads`, `isSearchRebuildQueued`, `contentHistoricalMaintenanceQueueTask`.

### Behavior and decisions

- **`search`** writes the documents of these records only, with `bulkIndex`. It never clears a collection, so an import causes no rebuild and adds nothing to popularity. Afterwards it checks that `core_search_index` has each document with the right visibility. An external engine is trusted when it accepts a write; nothing asks it per record.
- **Edits at the same time:** each record is read again after the write and written again if its document changed. An edit committed after that last read indexes itself later.
- **`publicReads`** runs the plugins' handlers, then expires the API's cached reads, pages and sitemaps, then posts one request per record to `content.revalidateOrigins`. Public records expire softly; hidden or deleted ones hard. After one origin failure, the rest of that batch isn't sent and is reported `originFailed`.
- **State is read again** each time, so a record hidden or deleted since gets a non-public document or none.
- **Quiet:** no event, notification, email, translation, mention or live message.
- **Dispatch** passes `tx` to `QueueModel.dispatch`, which inserts with it. It uses no `dedupeKey`: a request dropped because an older task is running may not cover the new records. Its priority is -10, after the app's own tasks.
- **Worker:** up to 5 attempts, each repeating the whole task. When only `rebuildActive` is left it waits a minute without using an attempt; the rebuild has its own attempt limit.
- **Reputation** isn't part of this: `createHistorical` creates no reactions. An importer that writes reactions calls `recountReputation(c, userIds)` from `@vitnode/api/lib/reactions/reputation`. It recomputes sums from the reactions, throws on failure and returns how many totals changed. It emits `reputation.changed` for those; no first-party listener uses it. `queueReputationRecount` returns nothing and takes no `tx`, so it can't prove anything.
- **Don't use `queueSearchRebuild` as proof.** `deduplicated: true` may mean a rebuild that already read past your records.
- **A changed name on an already public record** still needs `contentHistoricalAttributionEffects` at once (job 04). Files are checked by the download route on every request.

### Recovery recipe

Recommended, with the app running this version:

1. In the transaction that writes the records, call `dispatchContentHistoricalMaintenance(c, items, { tx })` and store each `taskId`, the `items` and your source mapping with the same `tx`.
2. Later, call `contentHistoricalMaintenanceTasks` and store `completed` when you see it.
3. On `failed` (fix the cause first) or `unresolved`, dispatch the stored `items` again. Store the new `taskId` in the transaction that dispatches it.

Without a running worker, or to do it in the script:

1. Store one pending row per record and kind of work in the same transaction: the `maintenance` JSON, `attempts`, `claimedUntil`, `lastCode`, `doneAt`.
2. Claim a batch with an update that takes rows with no `doneAt` and an expired or empty `claimedUntil`, sets a new lease and adds an attempt.
3. Call `runContentHistoricalMaintenance`. Set `doneAt` for `completed` only. Otherwise store `code`, release the lease and try again later. Stop at your own attempt limit and report the rest.
4. If the process dies, the lease expires and the next claim repeats the work, which is safe.
5. `publicReads` completes here only when the script's config has `redis` and `pageCache`. Otherwise dispatch that work, or accept `cacheUnreachable` if the app was stopped during the import and keeps its caches in memory.

### Crash cases

| Case | What happens | Evidence |
| --- | --- | --- |
| Before the commit | Records, task and mapping are all gone | probe: rollback leaves no queue row |
| After the commit, before dispatch | Can't happen with `tx`. In the script variant the pending row remains | probe for `tx`; the pending row is the host's |
| After dispatch, before the receipt is stored | Can't happen when the id is stored in the same transaction. Otherwise dispatch again; both tasks complete | probe: same records twice, one document |
| After the work, before it is acknowledged | Repeated with the same result. A worker's task goes back to `pending` when its lease ends | probe for the repeat; lease recovery is existing queue code, not exercised here |
| One of two operations fails | Reported per record and work. The worker repeats both | probe: engine down, caches done, `failed` after 5 attempts |
| Duplicate request | Two tasks, never dropped | probe |
| Later batch during a rebuild | `rebuildActive`; done after the rebuild ends, also when that failed | probe with the real rebuild handler and worker |

### Limits

- A rebuild that starts after `completed` and then fails for good can still remove documents, as for any content. It shows as a failed task in the AdminCP.
- A waiting rebuild with no worker running keeps `search` at `rebuildActive`.
- Finished tasks are deleted after `queue.retentionDays` or by an administrator. The status is then `unresolved`, never `completed`.
- A worker counts `publicReads` as done when its process has no page cache configured, as ordinary writes do. With several web instances and a page cache in memory, only the worker's instance is expired.
- An app without this version has no handler, so the task fails. Deploy first.
- Overlapping batches at the same time may block each other in PostgreSQL. One then fails and is repeated.
- A third-party plugin that listens to `created` or `published` has to register `contentMaintenance` to hear about imports.

### Checks

| Check | Result |
| --- | --- |
| `bun run test:unit` in `packages/api`, final code | 432 files, 7582 tests passed |
| `vitest run` in `plugins/forum`, `plugins/blog` | 131 and 47 passed |
| `tsc --noEmit` in `packages/api`, `plugins/forum`, `plugins/blog` | passed, after one type fix |
| Type-aware Oxlint and Oxfmt check on the 15 changed files | passed, after formatting one new file |
| `turbo build:plugins --filter=@vitnode/forum` (builds the API too) | passed |
| Type check of a consumer outside the repository, with the first recipe | passed |
| Throwaway probe on the source, forum-like fixture | 9 tests passed, after fixes to the probe |
| Throwaway probe on the built packages, real Forum plugin, on Bun | 11 checks passed |

Both probes used the in-memory database. It can't run the search table's upsert (`excluded`, the generated vector) or enforce the queue's dedupe index, so the upsert was replaced by a stand-in. Not run: integration tests, the full `bun run test`, repository lint, production and Cloudflare builds (job 09), a real database, Redis, page cache in Redis or search engine. `recountReputation` was only read, not run.

### Open for later jobs

- **Tests:** none were added, and no later test session is planned for this job. Cover the crash table, the codes, the second pass after an edit, `expireForumStats` and the forum's registration.
- **Job 07:** pass the `maintenance` of a batch to one `dispatch` call with the batch's `tx`. A task holds 100 records.
- **Job 08:** document the recipe, the codes, `contentMaintenance` in the `buildApiPlugin` reference, and "deploy first, then import". No MDX page was changed.
- **Job 09:** repeat the consumer check with the packed packages, and run `check:cloudflare`.
- **Next job (07):** nothing here blocks it.

## Job 07: Process bounded batches with caller-owned transactions

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed)

The current API composes, so there is no new helper. The working call sequence is in [07-recipe.md](07-recipe.md).

### Changed files

- `packages/api/src/content/server/service.ts`, `packages/api/src/content/server/editorial-service.ts`: one JSDoc paragraph on `createHistorical`. Both already had edits of jobs 03 and 04, which are untouched
- New `plans/core-migration/07-recipe.md`: the importer, the script and what they rely on

No export, signature, behavior, table or migration changed. `packages/api/dist` was rebuilt.

### Why no helper

- `createHistorical`, `resolveContentAttachmentNode`, `setContentHistoricalAttribution`, `bindContentAttachment` and `dispatchContentHistoricalMaintenance` all take the caller's `tx`. With the real forum, no statement ran outside the open transaction. A pool with one connection therefore can't block itself on this path.
- `batch-write.ts` only updates many rows alike. It can't create content and stays internal, like `forEachSqlBatch`.
- Creating a record takes about 10 statements, one after another. They carry the validation, placement, revision, audit and address rules, so they were not merged. The mapping lookups are one read per unit.

### Contract

| Moment | What is stored | What the caller sees |
| --- | --- | --- |
| Cancelled before or between units | Whole units only. The next one isn't read | `AbortError` |
| Cancelled or failed inside a unit | Nothing of that unit, task and mapping included | The error. The run stops there, so no hole |
| Deadlock or serialization failure (`40P01`, `40001`) | Nothing. The unit is repeated, 5 attempts at most | Nothing, or the error after the 5th |
| Commit refused | Nothing | The error, no success callback |
| Connection or process lost after the commit | The whole unit | An error or nothing. The next run finds the mapping and creates nothing again |
| Run again, also from the start | Nothing new. Later edits by people stay | Units with an empty `created` |

- **After an error, roll back.** `ContentDeliverySlugReserved` is thrown after the row was inserted. Caught in the same transaction, it leaves a topic without its address (seen in the probe). `tx.transaction()` around the call prevents that. This is what the new JSDoc says. `ContentHistoricalStateError` and `ContentProvenanceError` still leave the transaction usable.
- **Ids:** `maintenance.itemId` is text for every strategy. Store it, and read it back with `parseContentIdOf(definition, text)`.
- **Locks:** a unit holds a shared lock on its forums and files until the commit. Moderators who change that forum wait for it, another reason to keep units small.

| Bound | Where |
| --- | --- |
| Records per transaction | The host: `size`, at most 100 to fit one maintenance task |
| Memory | One unit. The next is read after the callback of the last. `CommittedUnit` holds keys and ids, 94 bytes for two records |
| Concurrency | One statement at a time per transaction. More importers are the host's choice |
| SQL parameters | Claims and lookups: a few per record. One document is one parameter. A record stores at most 1,000 mentions. Rows of to-many relations and repeatables are split by `forEachSqlBatch` (at most 500 rows and 32,000 parameters); tags are limited by the type's `tags.max` |

### Checks

| Check | Result |
| --- | --- |
| Probe outside the repository: the code of `07-recipe.md`, built packages, real Forum plugin | Bun 45 of 45 passed, Node 26 44 of 44 (no heap check there), after fixes to the probe |
| The same probe with 4 deliberate mistakes in the recipe (dispatch or attribution without `tx`, no claim, success before the commit) | each made it fail |
| Type check of the recipe and the script against the built package | passed |
| `tsc --noEmit` in `packages/api` | passed |
| Vitest: `historical-state`, `historical-effects`, `provenance`, `server-context` | 4 files, 93 tests passed |
| Type-aware Oxlint and Oxfmt check on the two `.ts` files, Oxfmt check on `07-recipe.md` | passed |
| `turbo build:plugins --filter=@vitnode/api` | passed |

The probe imported 8 records in 4 units of two: three topics, a guest's reply with a private file of another member, nested replies, a reply whose file is public, a closed topic and a hidden reply. It covered every row of the contract table, a confirmation that fails after the record was written, two importers at once, one that dies while the other waits, a key that is twice in the source, and an edit by a person before a repeated run. 300 units of 2 × 100 KB in one context kept the heap at 48 to 49 MB, with the stored rows removed after each unit.

Not run: the full unit and integration suites (only comments changed in shipped code), `bun run test`, repository lint, production and Cloudflare builds (job 09).

### Not proven

- **PostgreSQL:** the in-memory database has no locks between transactions. The waiting claim and the taken address were stand-ins in the probe, and the deadlock was a thrown error. The recipe relies on documented PostgreSQL behavior that was not run here.
- **Files:** the target files were rows in `core_files`. Uploading in a script was only read, not run.
- **Maintenance:** the tasks were stored with their records. Running them was job 06's probe.
- The type of the closing script was checked, not its `SIGINT` handling.

### Open for later jobs

- **Tests:** none were added. Worth one: no statement of `createHistorical` outside the caller's transaction.
- **Job 08:** use `07-recipe.md` in the guide, with the contract table and the note on errors. The current guide keeps a reply whose file can't be confirmed; the recipe leaves the file out first.
- **Job 09:** repeat the recipe with the packed packages. Only a trial on a real PostgreSQL database can prove the claim between two importers.
- **Next job (08):** nothing here blocks it.

## Job 08: Document a complete, recoverable import

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed). No code behavior changed. The rendered pages were not opened: this queue may not start a server.

### Changed files

In `apps/web/content/docs`:

- `content-engine/historical-content.mdx`: rewritten as one import, from tables to a finished run
- New `content-engine/historical-content-recovery.mdx`: failure table, completion, limits, unsupported cases
- `content-engine/historical-content-api.mdx`: now covers `createHistorical`, the attachment node, the remaining work with its codes, and `contentMaintenance`. Feature opt-ins, conflicts and name removal moved here from the guide
- New `dev/advanced/server-scripts.mdx`: `withServerContext` and `closeDatabase`
- `content-engine/access-attachments.mdx` (already had job 01's edit): an unconfirmed private file shows as restricted
- `content-engine/events.mdx`, `content-engine/services.mdx`, `dev/events/built-in-events/content-engine.mdx`: one row or link each
- `content-engine/meta.json`, `dev/advanced/meta.json`: the two new pages

New `apps/web/src/docs/examples/author-attribution.tsx`: a live preview of the four author labels, used by the guide and the reference.

### Decisions

- **The guide differs from `07-recipe.md`.** One transaction holds one discussion instead of a fixed number of records, so it needs no parent lookup, checkpoint or stream. It claims every source id of the discussion first. The recipe remains the version for archives where one discussion doesn't fit a transaction.
- **Pending work has its own table**, one row per task with the stored `items`, so failed or forgotten tasks can be sent again.
- **A refused file** becomes the text "[Attachment not available]" and its code is stored. A binding that fails afterwards rolls the discussion back.
- **Files** are uploaded in an earlier step with their own mapping. Their source id is also in `core_files.metadata`, to find leftovers.
- The queue-task example was replaced by the script. The guide says that `importThread` also works in a queue task.
- The queue screenshot is an existing capture that shows other core tasks, not an import's task.

### Call sequence for job 09

The titled code blocks of `historical-content.mdx` are complete files: `plugins/archive/src/database/imports.ts`, `plugins/archive/src/lib/{store-file,import-thread,finish-import}.ts` and `apps/api/src/import-archive.ts`. The only things a consumer supplies are the `archive` package, `vitnode.api.config.ts` and a forum with id 1. Expected output: `topic:12 imported` and `{ open: 1, problems: [] }`, then, once the task is completed, `topic:12 known` and `{ open: 0, problems: [] }`.

### Checks

| Check | Result |
| --- | --- |
| Type check of the guide's code blocks and `count-members.ts`, taken from the MDX, against the built declarations | passed |
| Type check of the names, statuses, codes and signatures the reference states | passed |
| Throwaway probe on Bun: the guide's script and functions as printed, built packages, real Forum plugin, in-memory database, real Local storage adapter | 29 of 29 passed |
| 8 changed pages compiled with the docs' Fumadocs preset and rendered with stub components; their links, and links from other pages to them, with anchors | 108 links, 0 problems, after fixing the checker itself |
| `node --test src/tests/*.test.ts` in `apps/web` | 50 passed |
| `tsc --noEmit` in `apps/web`; type-aware Oxlint and Oxfmt check on the example | passed |
| The example rendered to HTML with the English messages | four labels as documented |
| Oxfmt check on the MDX pages | reports the new pages, and also untouched pages next to them. MDX isn't formatted in this repository, so nothing was changed |

The probe covered the output of both runs, dates, the stored attachment node, the public address, quietness, no statement outside an open transaction, a failed and a forgotten task, rollback of a failed binding and of a failed work row, a file left over by a crash, a refused public file, shared and repeated source ids, two imports at once, and more than 100 open tasks.

### Not proven

- **Database and worker:** no real PostgreSQL. The waiting claim is a stand-in, and task statuses were set by hand; the worker itself was job 06's probe.
- **Node:** the guide's script ran on Bun only. The `tsx` commands were not run.
- **Browser:** no page, preview or download was opened. The guide's "Check the result" steps were not walked through in an app. The production docs build is job 09's.
- `count-members.ts` was only type-checked.

### Open for later jobs

- **Job 09:** build the docs, open the four main pages, and run the call sequence above with the packed packages, on Node too.
- A screenshot of an imported topic is still worth adding. It needs a running app with the import done.
- **Next job (09):** nothing here blocks it.

## Job 09: Verify the public API from a consumer and report readiness

**Status: DONE** (2026-12-25, branch `canary`, nothing staged or committed). One defect of job 06 found and fixed. The verdict, checks and release handoff are in [RESULTS.md](RESULTS.md).

### Changed files

- Fix: `plugins/forum/src/api/lib/stats-cache.ts`, `expireForumStats` only. The user's edits in this file are untouched
- Tests, new: `packages/api/src/content/server/historical-maintenance.test.ts` (16, in the `ISOLATED` list), `packages/api/src/lib/reactions/reputation.test.ts` (2), `apps/web/src/tests/historical-import.test.ts` (6) with its files in `apps/web/src/tests/historical-import/`
- Tests, extended: `plugins/forum/src/api/lib/stats-cache.test.ts` (1), `packages/api/src/modules/queue/lib/process-queue-tasks.test.ts` (1)
- Test helpers of job 05, extended: `packages/api/src/tests/historical-import.ts` (`createImportInstallation`: scripts and apps on one database), `packages/api/src/tests/memory-db.ts`, `packages/api/vitest.config.ts`
- New `plans/core-migration/RESULTS.md`

No export, signature, route, table or migration changed.

### Defect

Two maintenance tasks at once overwrote each other's forum statistics stamp, and both reported `pluginFailed`. The worker runs 5 at a time, so an import with a task per discussion could use up their attempts. `expireForumStats` now accepts any stamp newer than the call and still throws when the cache can't be written.

### Covered

| Area | Cases |
| --- | --- |
| Units | Failure in the second record and after the last one: ten tables stay empty. Retry once, repeat without duplicates. No statement outside the caller's transaction. Cancelled between commits, then units of another size. 205 records in tasks of 100, 100 and 5 |
| Recovery | Work left by a script, done by the app for records edited, hidden and deleted since. Work kept by the host, repeated only where open. A lost answer. 5 attempts, then `failed`. A deleted task is `unresolved`. The first ordinary edit has its event and notifies only the new mention |
| Rebuilds | A rebuild that has read its rows before the batch commits, one that fails for good, one that starts between write and check, one of another collection |
| Codes | `cacheUnreachable`, `searchFailed`, `pluginFailed`, `rebuildActive`, `recordChanging`, `documentRejected`, `documentMissing`, `targetUnknown`, `originFailed`. Not covered: `cacheFailed` |
| Queue | A worker whose lease ended can't overwrite the result of the one that took over |
| Points | Recounting twice, and more than one batch. The `UPDATE ... FROM (VALUES ...)` is a stand-in |
| Consumer | Packed tarballs outside the repository. The guide's plugin is built and type-checked, its script runs as printed. Topic and guest reply with old dates, a mention and another member's private file; the process dies after the commit; the app finishes through its real cron route. A permitted reader, two denied members and a guest over HTTP with real sessions. Counts before and after. Dates in a request are refused |

The consumer packs with `bun pm pack` and runs under `node --test`, where `apps/web` has its other tests. It takes about 7 seconds and needs no network or service.

### Notes

- With Bun, `console.log` prints `{ open: 1, problems: [] }` of the guide on several lines. The guide shows Node's form.
- Two unrelated cron jobs (`site-branding-cleanup`, `clean`) log an error in the consumer, because the in-memory database can't read their SQL.
- **Queue finished.** Next is the pilot on a disposable PostgreSQL database described in RESULTS.md.

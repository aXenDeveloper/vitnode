import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { ContentActivityEntry } from "@vitnode/api/content/activity";
import type { ContentId } from "@vitnode/api/content/ids";
import type { RichTextDocument } from "@vitnode/api/content/rich-text";
import type { ContentTarget } from "@vitnode/api/content/target";

import {
  hashKey,
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { zodContentActivityEntry } from "@vitnode/api/content/activity";
import { zodRichTextDocument } from "@vitnode/api/content/rich-text";
import React from "react";
import { z } from "zod";

import type { ContentLiveRefreshStatus } from "@/tanstack/content/live-refresh";

import type { AutoTranslateItemRequest } from "../auto-translate/query";
import type {
  ContentPermissions,
  ContentPermissionsResponse,
} from "../content/permissions";
import type { ContentCommentsLive, ContentCommentsLiveSnapshot } from "./live";
import type {
  ContentCommentNode,
  ContentCommentsBranches,
  ContentCommentsThreadPage,
  ContentCommentTreeNode,
  ContentCommentWriteOutcome,
} from "./thread";

import { useSessionQuery } from "../auth/session-query";
import { useAutoTranslateContext } from "../auto-translate/scope";
import { useContentLiveRefresh } from "../content/live-refresh";
import {
  queryContentPermissions,
  useContentPermissions,
} from "../content/permissions";
import { invalidateContentFollows } from "../follow/query";
import { contentCommentAuthor } from "./author";
import { ContentCommentsRequestError, createContentCommentsLive } from "./live";
import {
  buildContentCommentTree,
  CONTENT_COMMENT_ANCHOR_PREFIX,
  contentCommentRecords,
  contentCommentUnreadIds,
  contentCommentWriteOutcome,
  shareContentCommentTree,
} from "./thread";

/** The response of a typed `fetcher` call, as the comments hook reads it. */
export interface ContentCommentsApiResponse {
  json: () => Promise<unknown>;
  ok: boolean;
  status: number;
}

/** What a typed response's `2xx` member resolves `json()` to. */
type OkBody<R> = R extends { json: () => Promise<infer T>; ok: true }
  ? T
  : never;

type NodeOf<R> = OkBody<R> extends { items: readonly (infer N)[] } ? N : never;

/** The comment record of a thread response, as the content type's public API serves it. */
export type ContentCommentRecordOf<R> = NonNullable<
  NodeOf<R> extends { record: infer T } ? T : never
>;

/** The id type of a thread response: `number`, or `string` for a uuid content type. */
export type ContentCommentIdOf<R> =
  NodeOf<R> extends { id: infer I extends ContentId } ? I : never;

/** Values a comment's edit form opens with, from `GET /{id}/edit`. */
export interface ContentCommentEditable {
  body: RichTextDocument;
  /**
   * `true` when the form opened on the author's edit that still waits for a
   * moderator, not on the public text.
   */
  proposed: boolean;
  /** The version to send as `expectedVersion`, with editorial revisions on. */
  version: number | undefined;
}

/** How an action that is not a form ended. */
export type ContentCommentActionResult =
  | { ok: false; status: number }
  | { ok: true };

/** An action that can run on several comments at once. */
export type ContentCommentsBulkAction = "delete" | "hide" | "unhide";

/**
 * How an action on several comments ended. Each comment is its own request,
 * so some can succeed while the server refuses others.
 */
export interface ContentCommentsBulkResult<TId extends ContentId> {
  /** The refused comments, each with its status - `0` when unreachable. */
  failed: { id: TId; status: number }[];
  succeeded: TId[];
}

/** An action running on one comment; other actions on it wait. */
export interface ContentCommentBusy<TId extends ContentId> {
  action: "delete" | "edit" | "hide" | "unhide";
  id: TId;
}

/**
 * Wires one comment thread to a content type's typed public API. Every
 * callback calls `fetcher` inline and returns its response as is, so plugin,
 * module, path, inputs and answers stay inferred from the plugin's routes.
 * Leave an action out and its button never shows.
 */
export interface ContentCommentsConfig<
  R extends ContentCommentsApiResponse,
  TRecord = ContentCommentRecordOf<R>,
> {
  /**
   * Reads what happened to the commented record - `GET /thread/activity`
   * with `root` and the page's `locale`. The default section shows each
   * entry between the comments at the time it happened, like "Ada closed
   * this" or "Bob moved this from Help to Ideas", while sorted oldest or
   * newest first. Leave it out for comments without a timeline.
   */
  activity?: () => Promise<ContentCommentsApiResponse>;
  /**
   * Whether the access rules of the commented record let this visitor reply -
   * the `canComment` flag a container, a category or `GET /permissions`
   * reported. `false` swaps the composer for a "no access" note and hides
   * **Reply**; the server checks again on every write. Defaults to `true`.
   */
  allowed?: boolean;
  /**
   * Names the translatable fields of one comment as the page renders them,
   * usually `autoTranslateItem(type, record.id, { body: record.body })`, or
   * `null` to skip it. Inside an `AutoTranslateScope`, every page and live
   * branch then arrives with its saved translations, so a reader with
   * automatic translation on never sees the original first.
   */
  autoTranslate?: (record: TRecord) => AutoTranslateItemRequest | null;
  /**
   * Re-reads a few top-level branches - `GET /thread/branches` with `root`
   * and `ids` joined by commas (left out when there are none). With it, a
   * write refreshes only the branch it touched instead of every loaded page,
   * and `live` can keep the thread current. Without it, a write re-reads
   * every loaded page.
   */
  branches?: (
    ids: ContentCommentIdOf<R>[],
  ) => Promise<ContentCommentsApiResponse>;
  /**
   * The visitor may still comment under the closed record: its
   * `GET /permissions` answer has `canComment`, as for a moderator with
   * `can_comment_closed`. They keep the composer and **Reply**, under a note
   * that the discussion is closed. `null` while the permissions load: the
   * composer shows a skeleton instead of guessing. Ignored while `closed` is
   * `false`. Defaults to `false`.
   */
  canCommentClosed?: boolean | null;
  /**
   * The commented record is closed to new comments - it has `closedAt`. The
   * composer becomes a "closed" note, for guests too, and **Reply** hides,
   * unless `canCommentClosed`; the server refuses such writes anyway.
   * Defaults to `false`.
   */
  closed?: boolean;
  /**
   * Opens a new top-level comment or a reply - `POST /` with the root record,
   * `body` and `parent: parentId`. Without it nobody can comment here.
   */
  create?: (input: {
    body: RichTextDocument;
    parentId: ContentCommentIdOf<R> | null;
  }) => Promise<ContentCommentsApiResponse>;
  /** Deletes one comment - `POST /{id}/delete`. Asks for confirmation first. */
  delete?: (id: ContentCommentIdOf<R>) => Promise<ContentCommentsApiResponse>;
  /** Edits the author's own comments, or any as a moderator. */
  edit?: {
    /** Reads the editable values - `GET /{id}/edit`. */
    load: (id: ContentCommentIdOf<R>) => Promise<ContentCommentsApiResponse>;
    /**
     * Saves - `PATCH /{id}`. Send `expectedVersion` when the content type has
     * editorial revisions; it is `undefined` without them, and the last save
     * wins.
     */
    save: (
      id: ContentCommentIdOf<R>,
      input: { body: RichTextDocument; expectedVersion: number | undefined },
    ) => Promise<ContentCommentsApiResponse>;
  };
  /**
   * The name of the rich-text field that holds the comment's text, in the
   * public record and in `GET /{id}/edit`'s `values`. Defaults to `"body"`.
   */
  field?: string;
  /**
   * Who wrote and edited a comment - `GET /{id}/history` - and the text
   * before and after one edit - `GET /{id}/history/{revisionId}`. Content
   * types with editorial revisions have both routes. With it, an "edited"
   * link next to the date opens the history; signed-in members only.
   */
  history?: {
    entry: (
      id: ContentCommentIdOf<R>,
      revisionId: number,
    ) => Promise<ContentCommentsApiResponse>;
    list: (id: ContentCommentIdOf<R>) => Promise<ContentCommentsApiResponse>;
  };
  /**
   * When the signed-in reader last read this thread, as an ISO date, from the
   * plugin's own read tracking. Read it before the page marks the thread read
   * again, and keep it for the whole visit. Comments other people published
   * after it are unread: the default section draws an **Unread comments**
   * line above the first conversation that holds one, while sorted oldest
   * first. `null` or left out (a guest, a thread never read) draws no line.
   */
  lastReadAt?: null | string;
  /** Enables member uploads bound to this comment content type. */
  uploadContentType?: string;
  /** Extra controls for new replies. Append plain text to the draft without submitting. */
  replyTools?: (append: (text: string) => boolean) => React.ReactNode;
  /**
   * Keeps the thread current while it is on screen, over the shared
   * WebSocket: changed branches are re-read with `branches` (required) and
   * merged in place, new comments are added under a divider, and a
   * reconnect re-reads the loaded pages. Leave it out for a
   * thread that only changes on reload.
   */
  live?: {
    /** The comment content type's id, e.g. `blogCommentContentType.id`. */
    contentTypeId: string;
    /** The root record the thread hangs off. */
    rootId: ContentId;
  };
  /**
   * The deepest level a reply may sit at - the content type's
   * `thread.maxDepth`. Leave it out for flat comments: **Reply** never shows.
   */
  maxDepth?: number;
  /**
   * Refreshes the plugin's own queries after a successful write, such as a
   * comment count elsewhere on the page. The thread and its permissions are
   * refreshed already.
   */
  onChanged?: (queryClient: QueryClient) => Promise<void> | void;
  /** Comments per page, 1-50. Defaults to 20. */
  pageSize?: number;
  /**
   * Asks what the visitor may do with the comments on screen -
   * `GET /permissions` with `ids` joined by commas. Without it every comment
   * reads as "no actions".
   */
  permissions?: (
    ids: ContentCommentIdOf<R>[],
  ) => Promise<ContentCommentsApiResponse>;
  /**
   * The thread's query key prefix, unique per root record, e.g.
   * `[manifest.id, "comments", article.id]`. The thread is cached under
   * `[...queryKey, "thread"]` and the permissions under
   * `[...queryKey, "permissions", ...]`.
   */
  queryKey: QueryKey;
  /**
   * The reacted-to record for the reaction bar - `contentTarget(manifest.id,
   * commentContentType, id)` from `@vitnode/core/content`. Shows only where
   * the server answers `canReact` (the content type has `reactions`).
   */
  reactions?: (id: ContentCommentIdOf<R>) => ContentTarget;
  /**
   * Validates each loaded comment's public record, for custom rendering that
   * reads its fields: the thread route types records loosely, so this is
   * what gives `TRecord` its shape. A record that does not match fails the
   * page like a refused request. Leave it out for the default rendering.
   */
  record?: z.ZodType<TRecord>;
  /**
   * The reported record for **Report** - `contentTarget(manifest.id,
   * commentContentType, id)` from `@vitnode/core/content`. Shows only where
   * the server answers `canReport`.
   */
  report?: (id: ContentCommentIdOf<R>) => ContentTarget;
  /** Reads one page - `GET /thread` with `root`, `first` and `after`. */
  thread: (page: { after: null | string; first: number }) => Promise<R>;
  /** Hides and shows comments again - `POST /{id}/hide` and `/unhide`. */
  visibility?: {
    hide: (
      id: ContentCommentIdOf<R>,
      input: { reason: null | string },
    ) => Promise<ContentCommentsApiResponse>;
    unhide: (id: ContentCommentIdOf<R>) => Promise<ContentCommentsApiResponse>;
  };
}

const DEFAULT_PAGE_SIZE = 20;

/** Requests a bulk action keeps in flight at once. */
const BULK_CONCURRENCY = 4;

/**
 * Splits `ids` into rounds, deepest replies first, so a comment is deleted
 * after its selected replies and not kept as a placeholder for them.
 */
const bulkRounds = <TId extends ContentId>(
  ids: readonly TId[],
  depthOf: (id: TId) => number,
): TId[][] => {
  const byDepth = Map.groupBy(new Set(ids), depthOf);

  return [...byDepth].toSorted(([a], [b]) => b - a).map(([, round]) => round);
};

type WriteTarget<TId> = { id: TId } | { parentId: null | TId };

const noopSubscribe = () => () => undefined;

const NO_ACTIVITY: readonly ContentActivityEntry[] = [];

const EMPTY_LIVE_SNAPSHOT: ContentCommentsLiveSnapshot = {
  arrived: [],
  refreshError: false,
};

const emptySnapshot = () => EMPTY_LIVE_SNAPSHOT;

const zodWrittenRecord = z.object({
  approval: z.object({ status: z.string() }).nullable(),
  status: z.string(),
});

/**
 * The thread's infinite query, for warming the first page in a route's
 * `loader` with `queryClient.infiniteQuery(...)`, so the comments arrive with
 * the page's HTML. `useContentComments` reads the same cache entry.
 * Universal.
 *
 * @throws A `ContentCommentsRequestError` from `queryFn`, carrying the
 * `status`, when the thread route answers anything but `2xx`.
 */
export const contentCommentsQueryOptions = <
  R extends ContentCommentsApiResponse,
  TRecord = ContentCommentRecordOf<R>,
>({
  pageSize = DEFAULT_PAGE_SIZE,
  prepare,
  queryKey,
  record,
  thread,
}: Pick<
  ContentCommentsConfig<R, TRecord>,
  "pageSize" | "queryKey" | "record" | "thread"
> & {
  prepare?: PrepareRecords<TRecord>;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (
      last: ContentCommentsThreadPage<TRecord, ContentCommentIdOf<R>>,
    ) => (last.pageInfo.hasNextPage ? last.pageInfo.endCursor : null),
    initialPageParam: null as null | string,
    queryFn: async ({ pageParam }) =>
      await readContentCommentsPage({
        after: pageParam,
        first: pageSize,
        prepare,
        record,
        thread,
      }),
    queryKey: [...queryKey, "thread"],
    // Live threads can verify the snapshot at join. Let an immediate return
    // reuse only the first page with a known revision. Writes invalidate it.
    staleTime: ({ state }) =>
      state.data?.pages.length === 1 && state.data.pages[0].revision
        ? 10_000
        : 0,
  });

const zodActivityPage = z.object({ items: z.array(zodContentActivityEntry) });

/**
 * The commented record's activity, for warming it in a route's `loader` with
 * `queryClient.query(...)`, so the timeline between the comments arrives
 * with the page's HTML. `useContentComments` reads the same cache entry, and
 * its `refresh()` re-reads it. Universal.
 *
 * @throws From `queryFn` when the activity route answers anything but `2xx`.
 */
export const contentCommentsActivityQueryOptions = ({
  activity,
  queryKey,
}: {
  /** Without it the query answers an empty timeline. */
  activity: ContentCommentsConfig<never>["activity"];
  queryKey: QueryKey;
}) =>
  queryOptions({
    queryFn: async (): Promise<ContentActivityEntry[]> => {
      if (!activity) return [];
      const res = await activity();
      if (!res.ok)
        throw new Error(`Loading the activity answered ${res.status}.`);

      return zodActivityPage.parse(await res.json()).items;
    },
    queryKey: [...queryKey, "activity"],
    staleTime: 10_000,
  });

const readPermissions = async <TId extends ContentId>(
  res: ContentCommentsApiResponse,
) => {
  if (!res.ok) throw new Error("Loading permissions failed.");

  // The typed response's `2xx` member is the permissions route's answer.
  return (await res.json()) as ContentPermissionsResponse<TId>;
};

/**
 * Warms what `useContentComments` asks `permissions` for the comments a
 * loader already fetched, so a moderator's checkboxes, **Select all** and
 * comment actions render on the server instead of appearing after hydration.
 * Pass the pages `contentCommentsQueryOptions` returned and the same
 * `queryKey` and `permissions` as the hook. Does nothing during a render
 * shared by every visitor; never throws.
 *
 * @example
 * ```ts
 * const comments = await queryClient
 *   .infiniteQuery(contentCommentsQueryOptions(thread))
 *   .catch(() => null);
 * await queryContentCommentPermissions(queryClient, {
 *   pages: comments?.pages,
 *   permissions: thread.permissions,
 *   queryKey: thread.queryKey,
 * });
 * ```
 */
export const queryContentCommentPermissions = async <TId extends ContentId>(
  queryClient: QueryClient,
  {
    pages = [],
    permissions,
    queryKey,
  }: {
    pages?: readonly Pick<ContentCommentsThreadPage<unknown, TId>, "items">[];
    permissions: (ids: TId[]) => Promise<ContentCommentsApiResponse>;
    queryKey: QueryKey;
  },
): Promise<void> => {
  // The same ids, in the same order, as the hook asks for.
  const ids = pages.flatMap(page =>
    page.items.flatMap(item => (item.record ? [item.id] : [])),
  );
  if (ids.length === 0) return;

  await queryContentPermissions(queryClient, {
    ids,
    queryKey,
    fetch: async batch => await readPermissions<TId>(await permissions(batch)),
  });
};

type PrepareRecords<TRecord> = (records: TRecord[]) => Promise<void>;

/** Validates each record of thread nodes with `record`, when given. */
const parseNodes = <TRecord, TId extends ContentId>(
  items: ContentCommentNode<TRecord, TId>[],
  record: undefined | z.ZodType<TRecord>,
): ContentCommentNode<TRecord, TId>[] =>
  record
    ? items.map(item => ({
        ...item,
        record: item.record === null ? null : record.parse(item.record),
      }))
    : items;

const readContentCommentsPage = async <
  R extends ContentCommentsApiResponse,
  TRecord,
>({
  after,
  first,
  prepare,
  record,
  thread,
}: Pick<ContentCommentsConfig<R, TRecord>, "record" | "thread"> & {
  after: null | string;
  first: number;
  prepare?: PrepareRecords<TRecord>;
}): Promise<ContentCommentsThreadPage<TRecord, ContentCommentIdOf<R>>> => {
  const res = await thread({ after, first });
  if (!res.ok) {
    throw new ContentCommentsRequestError(
      res.status,
      `Loading the comments answered ${res.status}.`,
    );
  }

  // The typed response's `2xx` member is the thread route's answer, and
  // without `record` its records keep the type the route gives them.
  const page = (await res.json()) as ContentCommentsThreadPage<
    TRecord,
    ContentCommentIdOf<R>
  >;

  const items = parseNodes(page.items, record);
  await prepare?.(contentCommentRecords([{ items }]));

  return { ...page, items };
};

const readEditable = (
  body: unknown,
  field: string,
): ContentCommentEditable | null => {
  if (typeof body !== "object" || body === null) return null;
  const { approval, values, version } = body as {
    approval?: null | { kind?: unknown; status?: unknown; values?: unknown };
    values?: Record<string, unknown>;
    version?: unknown;
  };
  const proposal =
    approval?.status === "pending" &&
    approval.kind === "edit" &&
    typeof approval.values === "object" &&
    approval.values !== null
      ? zodRichTextDocument.safeParse(
          (approval.values as Record<string, unknown>)[field],
        )
      : null;
  const current = zodRichTextDocument.safeParse(values?.[field]);
  const text = proposal?.success ? proposal.data : current.data;
  if (!text) return null;

  return {
    body: text,
    proposed: proposal?.success === true,
    version: typeof version === "number" ? version : undefined,
  };
};

/**
 * The state and actions of one comment thread, as `useContentComments`
 * returns them and every shared comments component reads them.
 */
export interface ContentCommentsController<
  TRecord = unknown,
  TId extends ContentId = ContentId,
> {
  /**
   * What happened to the commented record, oldest first, from `activity`.
   * Empty without it, while it loads, or when it failed.
   */
  activity: readonly ContentActivityEntry[];
  /**
   * Hides, shows again or deletes several comments: one request per comment,
   * so the server checks each one's permissions, with replies before the
   * comments they answer. The touched branches are refreshed once at the
   * end. Resolves with every comment refused (`409` while another action
   * runs, `404` when the action is not wired up).
   */
  bulk: (
    action: ContentCommentsBulkAction,
    ids: readonly TId[],
    options?: { reason?: null | string },
  ) => Promise<ContentCommentsBulkResult<TId>>;
  /** The action running right now, or `null`. Other actions wait for it. */
  busy: ContentCommentBusy<TId> | null;
  /** Whether the visitor may write a new comment here: signed in, with `create` given and `allowed`. */
  canComment: boolean;
  /** Whether **Reply** shows under `node`: replies allowed, under `maxDepth`, not hidden or removed. */
  canReply: (node: ContentCommentNode<TRecord, TId>) => boolean;
  /** Whether the commented record is closed to new comments, from `closed`. */
  closed: boolean;
  /** Whether the record is closed and its `canCommentClosed` is still loading. */
  closedPending: boolean;
  /** Whether the record is closed and this visitor may not comment under it anyway. */
  closedToViewer: boolean;
  /** Whether a signed-in visitor is kept from commenting by access rules. */
  commentLocked: boolean;
  /** Comments with an edit or reply form open, as `trackDraft` reported them. */
  draftIds: readonly TId[];
  /** Which actions the plugin wired up. A button also needs the server's `can*` answer. */
  features: {
    create: boolean;
    delete: boolean;
    edit: boolean;
    hide: boolean;
    /** The "edited" link opens the edit history, from `history`. */
    history: boolean;
    /** A reaction bar under each comment, from `reactions`. */
    reactions: boolean;
    replies: boolean;
    report: boolean;
    /** Warning authors reuses `report`'s target, so it is on whenever `report` is. */
    warn: boolean;
  };
  /** The rich-text field that holds a comment's text. */
  field: string;
  /** Whether more top-level comments wait on the server. */
  hasMore: boolean;
  /** Hides one comment, with an optional reason of at most 500 characters. */
  hide: (id: TId, reason: null | string) => Promise<ContentCommentActionResult>;
  /** The edit history reads from `history`, or `null` without it. */
  history: null | {
    entry: (id: TId, revisionId: number) => Promise<ContentCommentsApiResponse>;
    list: (id: TId) => Promise<ContentCommentsApiResponse>;
  };
  /** `true` while the next page loads. */
  isLoadingMore: boolean;
  /** `true` while comments already on screen are read again - not while loading more. */
  isRefreshing: boolean;
  /** `true` while the session is unknown, so the composer can wait for it. */
  isSessionPending: boolean;
  /** Every loaded entry, flat and depth first. */
  items: ContentCommentNode<TRecord, TId>[];
  /** Where the live subscription stands; `off` without `live`. */
  liveStatus: ContentLiveRefreshStatus;
  /** Reads what an edit form opens with: the public text, or the author's pending proposal. */
  loadEditable: (
    id: TId,
  ) => Promise<
    { ok: false; status: number } | { ok: true; value: ContentCommentEditable }
  >;
  /** Loads the next page; resolves to `false` when it failed. */
  loadMore: () => Promise<boolean>;
  /**
   * Live only: top-level comments by other people that were added at the end
   * of the thread while it was open, oldest first. Render
   * `ContentCommentsNewSeparator` before the first of them.
   */
  newCommentIds: readonly TId[];
  /** The visitor's permissions for one comment, all `false` until known or after a failure. */
  permissionsOf: (id: TId) => ContentPermissions;
  /** The thread's query key prefix, as given to `useContentComments`. */
  queryKey: QueryKey;
  /** The reacted-to target of one comment, or `null` without `reactions`. */
  reactionTarget: (id: TId) => ContentTarget | null;
  /** Re-reads every loaded page, its permissions and `onChanged`'s queries. */
  refresh: () => Promise<void>;
  /**
   * A background read of comments already on screen failed. They stay, as
   * they were; `retryRefresh()` asks again.
   */
  refreshError: boolean;
  /** Deletes one comment. One with replies stays as an anonymous placeholder. */
  remove: (id: TId) => Promise<ContentCommentActionResult>;
  /** Every public comment in the thread, at any depth. */
  replyCount: number;
  /** The reported target of one comment, or `null` without `report`. */
  reportTarget: (id: TId) => ContentTarget | null;
  /** Sends a new comment or a reply, as `useContentPublicWrite`'s `submit` request. */
  requestCreate: (input: {
    body: RichTextDocument;
    parentId: null | TId;
  }) => Promise<ContentCommentsApiResponse>;
  /** Sends an edit, as `useContentPublicWrite`'s `submit` request. */
  requestSave: (
    id: TId,
    input: { body: RichTextDocument; expectedVersion: number | undefined },
  ) => Promise<ContentCommentsApiResponse>;
  /** Retries the first load after an error. */
  retry: () => Promise<unknown>;
  /** Asks again for what a failed background refresh missed; resolves when done. */
  retryRefresh: () => Promise<void>;
  /** Marks one comment busy while its editor loads, so its menu waits. */
  setEditing: (id: null | TId) => void;
  /**
   * `pending` before the first page, `error` when it failed, then `success` -
   * also after a failed background refresh, which `refreshError` reports.
   */
  status: "error" | "pending" | "success";
  /**
   * Call with `true` while an edit or reply form is open on `id`, and `false`
   * when it closes. If a live update removes that comment meanwhile, it stays
   * on screen with `removed: true` and its text, so the form keeps what was
   * typed and can say why it can no longer be sent.
   */
  trackDraft: (id: TId, open: boolean) => void;
  /** The loaded comments as a tree, replies under their parents. */
  tree: ContentCommentTreeNode<TRecord, TId>[];
  /** `true` when a page held more nested replies than one answer carries. */
  truncated: boolean;
  /** Content type for member uploads, if enabled. */
  uploadContentType?: string;
  /** Extra controls for new replies. Append plain text to the draft without submitting. */
  replyTools?: (append: (text: string) => boolean) => React.ReactNode;
  /** Shows a hidden comment again. */
  unhide: (id: TId) => Promise<ContentCommentActionResult>;
  /**
   * Loaded comments by other people published after `lastReadAt`, at any
   * depth and depth first. Empty without `lastReadAt`. Comments in
   * `newCommentIds` are left out: they have their own separator.
   */
  unreadCommentIds: readonly TId[];
  /** The signed-in visitor's id, or `null`. */
  userId: null | number;
  /**
   * What a successful create or edit became, after refreshing the thread.
   * Call it with the record `useContentPublicWrite`'s `submit` returned; an
   * answer it cannot read counts as `draft`, never as posted.
   */
  written: (record: unknown) => Promise<ContentCommentWriteOutcome>;
}

/**
 * Keeps what the reader is reading in place when comments above the viewport
 * change: `capture` (called right before the change) remembers the first
 * comment whose top is on screen; after the next commit the page scrolls by
 * however far it moved. Browser scroll anchoring alone misses changes it does
 * not attribute to the anchor, and does nothing in some browsers.
 */
const useScrollAnchor = (pages: unknown): (() => void) => {
  const anchorRef = React.useRef<null | { element: Element; top: number }>(
    null,
  );

  React.useLayoutEffect(() => {
    const captured = anchorRef.current;
    anchorRef.current = null;
    if (!captured?.element.isConnected) return;
    const shift = captured.element.getBoundingClientRect().top - captured.top;
    if (Math.abs(shift) >= 1) window.scrollBy(0, shift);
  }, [pages]);

  return React.useCallback(() => {
    if (typeof document === "undefined") return;
    for (const element of document.querySelectorAll(
      `[id^="${CONTENT_COMMENT_ANCHOR_PREFIX}"]`,
    )) {
      const { top } = element.getBoundingClientRect();
      if (top >= 0) {
        anchorRef.current = { element, top };

        return;
      }
    }
  }, []);
};

/**
 * The live controller of one thread, when `branches` is wired: rebuilt when
 * the thread's key changes, following the query cache while mounted, and
 * always reading through the latest callbacks.
 */
const useLiveThread = <R extends ContentCommentsApiResponse, TRecord>({
  beforeChange,
  branches,
  pageSize,
  prepare,
  queryClient,
  queryKey,
  record,
  thread,
}: Pick<ContentCommentsConfig<R, TRecord>, "branches" | "record" | "thread"> & {
  beforeChange: () => void;
  pageSize: number;
  prepare?: PrepareRecords<TRecord>;
  queryClient: QueryClient;
  queryKey: QueryKey;
}): ContentCommentsLive<TRecord, ContentCommentIdOf<R>> | null => {
  type TId = ContentCommentIdOf<R>;

  const enabled = Boolean(branches);
  const key = `${hashKey(queryKey)}|${enabled ? "live" : "off"}`;
  const create = () =>
    enabled
      ? createContentCommentsLive<TRecord, TId>({
          permissionsKey: [...queryKey, "permissions"],
          queryClient,
          threadKey: [...queryKey, "thread"],
        })
      : null;
  const [state, setState] = React.useState(() => ({
    key,
    live: create(),
    queryClient,
  }));
  let { live } = state;
  if (state.key !== key || state.queryClient !== queryClient) {
    live = create();
    setState({ key, live, queryClient });
  }

  React.useEffect(() => {
    live?.setSource({
      beforeChange,
      readBranches: async ids => {
        if (!branches) {
          throw new ContentCommentsRequestError(0, "No `branches`.");
        }
        const res = await branches(ids);
        if (!res.ok) {
          throw new ContentCommentsRequestError(
            res.status,
            `Refreshing the comments answered ${res.status}.`,
          );
        }
        // The typed response's `2xx` member is the branches route's answer.
        const body = (await res.json()) as ContentCommentsBranches<
          TRecord,
          TId
        >;

        const parsed = body.branches.map(branch =>
          branch.status === "ok"
            ? { ...branch, items: parseNodes(branch.items, record) }
            : branch,
        );
        await prepare?.(
          contentCommentRecords(
            parsed.filter(branch => branch.status === "ok"),
          ),
        );

        return { ...body, branches: parsed };
      },
      readPage: async after =>
        await readContentCommentsPage({
          after,
          first: pageSize,
          prepare,
          record,
          thread,
        }),
    });
  });
  React.useEffect(() => live?.attach(), [live]);

  return live;
};

/**
 * Loads the saved translations of comments about to render, inside an
 * `AutoTranslateScope` and with `autoTranslate` given.
 */
const usePrepareRecords = <TRecord>(
  autoTranslate:
    | ((record: TRecord) => AutoTranslateItemRequest | null)
    | undefined,
): PrepareRecords<TRecord> | undefined => {
  const translations = useAutoTranslateContext();
  if (!autoTranslate || !translations) return undefined;

  return async records => {
    await translations.prime(
      records.flatMap(entry => autoTranslate(entry) ?? []),
    );
  };
};

/**
 * The comments as a tree. Hands back the previous tree's nodes for unchanged
 * branches, so one live update re-renders only the branch it touched.
 */
const useSharedTree = <TRecord, TId extends ContentId>(
  items: ContentCommentNode<TRecord, TId>[],
): ContentCommentTreeNode<TRecord, TId>[] => {
  const [shareTree] = React.useState(() => {
    let previous: ContentCommentTreeNode<TRecord, TId>[] = [];

    return (next: ContentCommentTreeNode<TRecord, TId>[]) => {
      previous = shareContentCommentTree(previous, next);

      return previous;
    };
  });

  return React.useMemo(
    () => shareTree(buildContentCommentTree(items)),
    [items, shareTree],
  );
};

const useLiveSnapshot = <TRecord, TId extends ContentId>(
  live: ContentCommentsLive<TRecord, TId> | null,
) =>
  React.useSyncExternalStore(
    live?.subscribe ?? noopSubscribe,
    live?.getSnapshot ?? emptySnapshot,
    live?.getSnapshot ?? emptySnapshot,
  );

/** The arrived comments still loaded that somebody else wrote. */
const useNewCommentIds = <TRecord, TId extends ContentId>({
  arrived,
  items,
  viewerId,
}: {
  arrived: ContentCommentsLiveSnapshot["arrived"];
  items: ContentCommentNode<TRecord, TId>[];
  viewerId: null | number;
}): TId[] =>
  React.useMemo(() => {
    if (arrived.length === 0) return [];
    const byKey = new Map(items.map(item => [String(item.id), item]));

    return arrived.flatMap(key => {
      const node = byKey.get(key);
      if (!node?.record) return [];
      const author = contentCommentAuthor(node.record);

      return viewerId !== null && author?.id === viewerId ? [] : [node.id];
    });
  }, [arrived, items, viewerId]);

/** Feeds the live controller from the thread's room; `off` without `live`. */
const useThreadSubscription = <TRecord, TId extends ContentId>({
  live,
  revision: loadedRevision,
  scope,
}: {
  live: ContentCommentsLive<TRecord, TId> | null;
  /** The revision of the only page loaded, when there is just one. */
  revision: ContentCommentsThreadPage<TRecord, TId>["revision"];
  scope: ContentCommentsConfig<never>["live"];
}): ContentLiveRefreshStatus => {
  const contentTypeId = scope?.contentTypeId;
  const rootId = scope?.rootId;
  const liveScope = React.useMemo(
    () =>
      live && contentTypeId !== undefined && rootId !== undefined
        ? { contentTypeId, kind: "thread" as const, rootId }
        : null,
    [live, contentTypeId, rootId],
  );

  return useContentLiveRefresh(liveScope, {
    onDenied: () => {
      live?.reconcile();
    },
    onSignal: signal => {
      live?.signal(signal);
    },
    onSubscribed: ({ reconnect, revision }) => {
      // Only a matching first page can skip the initial catch-up. Older
      // servers, reconnects and paged reads keep full reconciliation.
      if (!reconnect && revision && loadedRevision === revision) return;
      live?.reconcile({ jitter: reconnect });
    },
  });
};

/** Whether this visitor may comment, by session, access rules and `closed`. */
const writeAccessOf = ({
  allowed,
  canCommentClosed,
  closed,
  hasCreate,
  signedIn,
}: {
  allowed: boolean;
  canCommentClosed: boolean | null;
  closed: boolean;
  hasCreate: boolean;
  signedIn: boolean;
}) => ({
  canComment:
    hasCreate && signedIn && allowed && (!closed || canCommentClosed === true),
  closed,
  closedPending: closed && canCommentClosed === null,
  closedToViewer: closed && canCommentClosed === false,
  commentLocked: signedIn && !allowed,
});

/** What the loaded pages say about the whole thread. */
const threadTotalsOf = (
  pages:
    | readonly Pick<
        ContentCommentsThreadPage<unknown>,
        "replyCount" | "truncated"
      >[]
    | undefined,
) => ({
  replyCount: pages?.at(-1)?.replyCount ?? 0,
  truncated: pages?.some(page => page.truncated) ?? false,
});

const featuresOf = <R extends ContentCommentsApiResponse, TRecord>(
  config: ContentCommentsConfig<R, TRecord>,
): ContentCommentsController["features"] => ({
  create: Boolean(config.create),
  delete: Boolean(config.delete),
  edit: Boolean(config.edit),
  hide: Boolean(config.visibility),
  history: Boolean(config.history),
  reactions: Boolean(config.reactions),
  replies: config.maxDepth !== undefined,
  report: Boolean(config.report),
  warn: Boolean(config.report),
});

/**
 * The state and actions of one comment thread under a Content Engine record:
 * paginated loading, the reply tree, batched permissions for the comments on
 * screen, and create, edit, delete, hide and restore through the plugin's own
 * typed callbacks. A write refreshes the thread and its permissions only after
 * the server accepted it - only the branch it touched when `branches` is
 * given - and a second action on the same thread waits until the first one
 * settles. With `live`, other readers' changes arrive over the shared
 * WebSocket: changed branches are re-read and merged in place, new comments
 * are listed in `newCommentIds`, and a failed background read keeps the
 * comments on screen and sets `refreshError`.
 *
 * It renders nothing and shows no messages: hand it to `ContentComments` for
 * the default section, or to `ContentCommentsRoot` to lay out your own. The
 * server stays the authority - buttons follow its `can*` answers, an unknown
 * or failed answer reads as "not allowed", and a refused action reports its
 * status. Browser-only.
 *
 * @example
 * ```tsx
 * import { ContentComments, useContentComments } from "@vitnode/core/tanstack/comments";
 * import { fetcher } from "@vitnode/core/tanstack/fetcher";
 *
 * const comments = useContentComments({
 *   queryKey: [manifest.id, "comments", article.id],
 *   thread: async ({ after, first }) =>
 *     await fetcher({
 *       plugin: manifest.id,
 *       method: "get",
 *       module: "content/comments",
 *       path: "/thread",
 *       args: { query: { root: String(article.id), first, ...(after ? { after } : {}) } },
 *     }),
 *   create: async ({ body, parentId }) =>
 *     await fetcher({
 *       plugin: manifest.id,
 *       method: "post",
 *       module: "content/comments",
 *       path: "/",
 *       args: { body: { values: { article: article.id, body, parent: parentId } } },
 *     }),
 * });
 *
 * <ContentComments comments={comments} />;
 * ```
 */
export const useContentComments = <
  R extends ContentCommentsApiResponse,
  TRecord = ContentCommentRecordOf<R>,
>(
  config: ContentCommentsConfig<R, TRecord>,
): ContentCommentsController<TRecord, ContentCommentIdOf<R>> => {
  type TId = ContentCommentIdOf<R>;

  const queryClient = useQueryClient();
  const session = useSessionQuery();
  const {
    activity: requestActivity,
    allowed = true,
    autoTranslate,
    canCommentClosed = false,
    closed = false,
    branches: requestBranches,
    create,
    delete: remove,
    edit,
    history,
    lastReadAt = null,
    live: liveConfig,
    maxDepth,
    onChanged,
    pageSize,
    queryKey,
    reactions,
    record,
    report,
    thread,
    visibility,
  } = config;
  const field = config.field ?? "body";
  const user = session.data?.user;
  const viewerId = user?.id ?? null;
  const prepare = usePrepareRecords(autoTranslate);

  const comments = useInfiniteQuery(
    contentCommentsQueryOptions({
      pageSize,
      prepare,
      queryKey,
      record,
      thread,
    }),
  );
  const activity = useQuery({
    ...contentCommentsActivityQueryOptions({
      activity: requestActivity,
      queryKey,
    }),
    enabled: Boolean(requestActivity),
  });
  const pages = comments.data?.pages;
  const items = React.useMemo<ContentCommentNode<TRecord, TId>[]>(
    () => pages?.flatMap(page => page.items) ?? [],
    [pages],
  );
  const tree = useSharedTree(items);

  const captureScrollAnchor = useScrollAnchor(pages);
  const live = useLiveThread<R, TRecord>({
    beforeChange: captureScrollAnchor,
    branches: requestBranches,
    pageSize: pageSize ?? DEFAULT_PAGE_SIZE,
    prepare,
    queryClient,
    queryKey,
    record,
    thread,
  });
  const liveSnapshot = useLiveSnapshot(live);

  const newCommentIds = useNewCommentIds({
    arrived: liveSnapshot.arrived,
    items,
    viewerId,
  });
  const unreadCommentIds = React.useMemo(
    () =>
      contentCommentUnreadIds(items, {
        exclude: newCommentIds,
        lastReadAt,
        viewerId,
      }),
    [items, lastReadAt, newCommentIds, viewerId],
  );

  const liveStatus = useThreadSubscription({
    live,
    // Only a page read alone says which revision the whole thread is at.
    revision: pages?.length === 1 ? pages[0].revision : undefined,
    scope: liveConfig,
  });
  // One entry per open form, so a comment being edited and answered at once
  // stays until both close.
  const [draftIds, setDraftIds] = React.useState<readonly TId[]>([]);
  const trackDraft = React.useCallback(
    (id: TId, open: boolean) => {
      setDraftIds(ids =>
        open ? [...ids, id] : ids.filter((_, at) => at !== ids.lastIndexOf(id)),
      );
      live?.trackDraft(id, open);
    },
    [live],
  );

  // Where the last write landed, so `written` refreshes only that branch.
  const lastWriteRef = React.useRef<null | WriteTarget<TId>>(null);
  const releaseNewHoldRef = React.useRef<(() => void) | null>(null);
  const releaseNewHold = () => {
    releaseNewHoldRef.current?.();
    releaseNewHoldRef.current = null;
  };

  const requestPermissions = config.permissions;
  const permissions = useContentPermissions<TId>({
    ids: requestPermissions
      ? items.flatMap(item => (item.record ? [item.id] : []))
      : [],
    queryKey,
    fetch: async ids => {
      if (!requestPermissions) return { items: [] };

      return await readPermissions<TId>(await requestPermissions(ids));
    },
  });

  const [busy, setBusy] = React.useState<ContentCommentBusy<TId> | null>(null);
  // Read and written only by event handlers: a second click lands before the
  // re-render that disables its button.
  const busyRef = React.useRef<ContentCommentBusy<TId> | null>(null);
  const markBusy = (next: ContentCommentBusy<TId> | null) => {
    busyRef.current = next;
    setBusy(next);
  };

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      onChanged?.(queryClient),
    ]);
  };

  // After a write: only the branch it touched, when `branches` is wired.
  const refreshAfterWrite = async (target: null | WriteTarget<TId>) => {
    if (!live || !target) {
      await refresh();

      return;
    }
    await Promise.all([
      "id" in target
        ? live.refresh([target.id])
        : target.parentId === null
          ? live.refreshTail()
          : live.refresh([target.parentId]),
      onChanged?.(queryClient),
    ]);
  };

  const run = async (
    id: TId,
    action: ContentCommentBusy<TId>["action"],
    request: () => Promise<ContentCommentsApiResponse>,
  ): Promise<ContentCommentActionResult> => {
    if (busyRef.current) return { ok: false, status: 409 };
    markBusy({ action, id });
    try {
      const res = await request().catch(() => null);
      if (!res) return { ok: false, status: 0 };
      if (!res.ok) return { ok: false, status: res.status };
      await refreshAfterWrite({ id });

      return { ok: true };
    } finally {
      markBusy(null);
    }
  };

  const bulk = async (
    action: ContentCommentsBulkAction,
    ids: readonly TId[],
    { reason = null }: { reason?: null | string } = {},
  ): Promise<ContentCommentsBulkResult<TId>> => {
    const request =
      action === "delete"
        ? remove
        : action === "hide"
          ? visibility &&
            (async (id: TId) => await visibility.hide(id, { reason }))
          : visibility?.unhide;
    const refuseAll = (status: number) => ({
      failed: ids.map(id => ({ id, status })),
      succeeded: [],
    });
    if (!request) return refuseAll(404);
    if (busyRef.current) return refuseAll(409);
    if (ids.length === 0) return { failed: [], succeeded: [] };

    const depths = new Map(items.map(item => [item.id, item.depth]));
    const statuses = new Map<TId, number>();
    try {
      for (const round of bulkRounds(ids, id => depths.get(id) ?? 0)) {
        const queue = [...round];
        const worker = async () => {
          for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
            markBusy({ action, id });
            const res = await request(id).catch(() => null);
            statuses.set(id, res ? (res.ok ? 200 : res.status) : 0);
          }
        };
        await Promise.all(
          Array.from(
            { length: Math.min(BULK_CONCURRENCY, round.length) },
            worker,
          ),
        );
      }

      const succeeded = [...statuses].flatMap(([id, status]) =>
        status === 200 ? [id] : [],
      );
      if (succeeded.length > 0) {
        if (live) {
          await Promise.all([
            live.refresh(succeeded),
            onChanged?.(queryClient),
          ]);
        } else {
          await refresh();
        }
      }

      return {
        failed: [...statuses].flatMap(([id, status]) =>
          status === 200 ? [] : [{ id, status }],
        ),
        succeeded,
      };
    } finally {
      markBusy(null);
    }
  };

  const missing = { ok: false as const, status: 404 };

  const access = writeAccessOf({
    allowed,
    canCommentClosed,
    closed,
    hasCreate: Boolean(create),
    signedIn: Boolean(user),
  });

  return {
    activity: activity.data ?? NO_ACTIVITY,
    bulk,
    busy,
    ...access,
    canReply: node =>
      access.canComment &&
      maxDepth !== undefined &&
      !node.hidden &&
      !node.removed &&
      node.depth < maxDepth,
    features: featuresOf(config),
    draftIds,
    field,
    hasMore: comments.hasNextPage,
    newCommentIds,
    unreadCommentIds,
    hide: async (id, reason) =>
      visibility
        ? await run(
            id,
            "hide",
            async () => await visibility.hide(id, { reason }),
          )
        : missing,
    history: history ?? null,
    isLoadingMore: comments.isFetchingNextPage,
    isRefreshing:
      comments.isFetching &&
      !comments.isPending &&
      !comments.isFetchingNextPage,
    isSessionPending: session.isPending,
    items,
    liveStatus,
    loadEditable: async id => {
      if (!edit) return missing;
      const res = await edit.load(id).catch(() => null);
      if (!res) return { ok: false, status: 0 };
      if (!res.ok) return { ok: false, status: res.status };
      const value = readEditable(await res.json().catch(() => null), field);

      return value ? { ok: true, value } : { ok: false, status: 0 };
    },
    loadMore: async () => {
      const result = await comments.fetchNextPage();

      return !result.isError;
    },
    permissionsOf: permissions.of,
    refresh,
    refreshError: comments.isRefetchError || liveSnapshot.refreshError,
    remove: async id =>
      remove ? await run(id, "delete", async () => await remove(id)) : missing,
    queryKey,
    ...threadTotalsOf(pages),
    reactionTarget: id => reactions?.(id) ?? null,
    reportTarget: id => report?.(id) ?? null,
    requestCreate: async input => {
      if (!create) throw new Error("This thread has no `create`.");
      lastWriteRef.current = { parentId: input.parentId };
      releaseNewHold();
      // A comment may follow its thread on the server (auto-follow), so the
      // Follow control re-reads instead of writing a second time.
      const followed = (res: ContentCommentsApiResponse) => {
        if (res.ok) void invalidateContentFollows(queryClient);

        return res;
      };
      if (input.parentId !== null) return followed(await create(input));

      releaseNewHoldRef.current = live?.holdNew() ?? null;
      try {
        const res = followed(await create(input));
        if (!res.ok) releaseNewHold();

        return res;
      } catch (error) {
        releaseNewHold();
        throw error;
      }
    },
    requestSave: async (id, input) => {
      if (!edit) throw new Error("This thread has no `edit`.");
      lastWriteRef.current = { id };

      return await edit.save(id, input);
    },
    retry: async () => await comments.refetch(),
    retryRefresh: async () => {
      if (comments.isRefetchError) {
        await comments.refetch();

        return;
      }
      await live?.retry();
    },
    setEditing: id => {
      markBusy(id === null ? null : { action: "edit", id });
    },
    status: comments.data ? "success" : comments.status,
    uploadContentType: config.uploadContentType,
    replyTools: config.replyTools,
    trackDraft,
    tree,
    unhide: async id =>
      visibility
        ? await run(id, "unhide", async () => await visibility.unhide(id))
        : missing,
    userId: viewerId,
    written: async record => {
      const target = lastWriteRef.current;
      lastWriteRef.current = null;
      try {
        await refreshAfterWrite(target);
      } finally {
        releaseNewHold();
      }
      const parsed = zodWrittenRecord.safeParse(record);

      return parsed.success ? contentCommentWriteOutcome(parsed.data) : "draft";
    },
  };
};

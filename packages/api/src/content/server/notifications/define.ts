import type { Context } from "hono";

import { z } from "zod";

import type {
  AnyNotificationTypeDefinition,
  NotificationTypeDefinition,
} from "../../../lib/notifications/registry";
import type { NotificationEmailMode } from "../../../lib/notifications/types";
import type { EnvVitNode } from "../../../middlewares/global.middleware";
import type { ContentSubmissionKind } from "../../approvals/const";
import type {
  AnyContentTypeDefinition,
  ContentFieldsOf,
  ContentPublicOwnershipField,
  ContentSelect,
} from "../../types";

import { MEMBER_FOLLOW_CONTEXT_TYPE } from "../../../lib/member-follows/limits";
import { buildNotificationType } from "../../../lib/notifications/registry";
import { contentContainerFieldOf } from "../../containers/association";
import { ContentEngineError } from "../../errors";
import { contentNotificationAccess } from "./access";

/**
 * When a content notification rule runs.
 *
 * - `firstPublication`: the record became public for the first time - a plain
 *   publish, a scheduled publish when it fires, or the approval of a create.
 *   Once per record, ever: unpublishing, hiding, restoring and republishing
 *   never fire it again.
 * - `moderationDecision`: a moderator approved or rejected one submission.
 *   Once per submission, so each review cycle can notify again.
 * - `approvalSubmitted`: a new record or an edit started waiting in the
 *   approval queue. Once per submission, so a resubmission notifies again.
 */
export type ContentNotificationTrigger =
  | "approvalSubmitted"
  | "firstPublication"
  | "moderationDecision";

/**
 * The triggers a custom rule can use. `approvalSubmitted` - a submission
 * started waiting for a moderator - belongs to the `approvalPending` preset,
 * whose recipients come from moderator permissions.
 */
export type ContentCustomNotificationTrigger = Exclude<
  ContentNotificationTrigger,
  "approvalSubmitted"
>;

export type ContentModerationDecisionStatus = "approved" | "rejected";

/** A to-one, shared `field.user()` field of `TDefinition`. */
export type ContentNotificationUserField<TDefinition> =
  ContentPublicOwnershipField<ContentFieldsOf<TDefinition>>;

/** A shared `field.user()` field of `TDefinition`, to-one or to-many. */
export type ContentNotificationPeopleField<TDefinition> = string &
  {
    [
      K in keyof ContentFieldsOf<TDefinition>
    ]: ContentFieldsOf<TDefinition>[K] extends {
      kind: "user";
    }
      ? ContentFieldsOf<TDefinition>[K] extends { localized: true }
        ? never
        : K
      : never;
  }[keyof ContentFieldsOf<TDefinition>];

/** The records a rule sees, loaded fresh when the intent is processed. */
export interface ContentNotificationRecords<TContent, TRoot> {
  /** The record the operation changed. */
  content: ContentSelect<TContent>;
  /** The reply it answers, for a threaded content type; otherwise `null`. */
  parent: ContentSelect<TContent> | null;
  /** The record a thread hangs off, when `root` is configured; otherwise `null`. */
  root: ContentSelect<TRoot> | null;
}

/** The moderation decision a `moderationDecision` rule reacts to. */
export interface ContentModerationDecision {
  /** Who submitted the proposal. Not always the record's author. */
  authorId: null | number;
  /** Whether the submission proposed a new record or an edit. */
  kind: ContentSubmissionKind;
  /** The moderator's reason, for a rejection. */
  reason: null | string;
  reviewerId: null | number;
  status: ContentModerationDecisionStatus;
  submissionId: number;
}

/**
 * What a custom rule's callbacks receive. They run in a background worker,
 * possibly more than once for the same operation, so they must be free of side
 * effects: compute and return, never send or write.
 */
export interface ContentNotificationContext<
  TContent,
  TRoot,
> extends ContentNotificationRecords<TContent, TRoot> {
  /**
   * Who performed the operation (`null` for a system action such as a
   * scheduled publish). Captured when the operation committed.
   */
  actorId: null | number;
  /**
   * The worker's context: `c.get("db")` and the other services work, but there
   * is no signed-in user - never read `c.get("user")` here.
   */
  c: Context<EnvVitNode>;
  contentTypeId: string;
  /** Set for `moderationDecision`, `null` otherwise. */
  decision: ContentModerationDecision | null;
  trigger: ContentNotificationTrigger;
}

/** Delivery defaults a member gets before choosing. Administrators can override them in the AdminCP. */
export interface ContentNotificationDefaults {
  /** Defaults to `"none"`. Anything else also enables email for the type. */
  email?: NotificationEmailMode;
  /** Defaults to `true`. */
  inApp?: boolean;
}

interface ContentNotificationPresetBase {
  /**
   * Preferences group, 1-50 of `a-z`, `0-9`, `_`, `-`. Defaults to
   * `"content"`.
   */
  category?: string;
  defaults?: ContentNotificationDefaults;
  /**
   * Allows email even when `defaults.email` is `"none"`, so members can opt
   * in. Implied by a `defaults.email` other than `"none"`.
   */
  email?: boolean;
  /**
   * Lucide icon name in kebab case shown next to the type on the preferences
   * page and in the AdminCP. Defaults to `"message-square-reply"` for
   * `threadReply`, `"gavel"` for `moderationDecision` and `"hourglass"` for
   * `approvalPending`.
   */
  icon?: string;
  /**
   * The persisted notification type id, such as `"newsroom.comment_reply"`:
   * plugin-scoped, dot-separated, at most 100 characters. Stored
   * notifications and member preferences refer to it, so never change it -
   * renaming the key in `rules` is safe, changing this is not.
   */
  id: string;
}

/**
 * New comments and replies in a thread. The root record's author hears about
 * a new top-level comment or reply in their thread; the author of the reply
 * being answered hears about the answer. A member who qualifies both ways gets
 * one notification, worded as a reply.
 */
export interface ContentThreadReplyPreset<
  TContent,
  TRoot,
> extends ContentNotificationPresetBase {
  /**
   * Merges a member's notifications for the same thread and relation into one
   * inbox item while they arrive within the window. Off by default, so each
   * comment is its own item that links to that comment.
   */
  grouping?: { windowMinutes: number };
  /**
   * API message keys, translated in the recipient's language. Titles receive
   * `{actor}` (the comment's author, or a fallback name) and `{title}`.
   */
  messages: {
    /** Shown to the root's author for a comment in their thread. */
    comment: string;
    /** One-line explanation on the preferences page. */
    description?: string;
    /**
     * Shown to a member who follows the root, for a comment or reply that is
     * neither in answer to them nor in their own root. Required with
     * `recipients.rootFollowers`.
     */
    followed?: string;
    /** The type's name on the preferences page. */
    label: string;
    /** Shown to the author of the reply being answered. */
    reply: string;
  };
  preset: "threadReply";
  recipients: {
    /** The content type's author field: the actor, and the author of a parent reply. */
    authorField: ContentNotificationUserField<TContent>;
    /** Notify the author of the reply being answered. Defaults to `true`. */
    parentAuthor?: boolean;
    /** The root's author field. Omit it to skip the root's author. */
    rootAuthorField?: ContentNotificationUserField<TRoot>;
    /**
     * Notify members who follow the root (it needs `follow: true`), with
     * their saved delivery. A follower who is also the parent's or root's
     * author gets one notification, worded as a reply or comment, and the
     * follow adds the channels their preferences leave out. Defaults to
     * `false`.
     */
    rootFollowers?: boolean;
  };
  /**
   * The same-site path the notification opens, such as the root's page with
   * an anchor to the comment. Called when the intent is processed.
   */
  target: (records: {
    content: ContentSelect<TContent>;
    parent: ContentSelect<TContent> | null;
    root: ContentSelect<TRoot>;
  }) => string;
  /**
   * The `{title}` the messages receive. Defaults to the root's
   * `admin.titleField`.
   */
  title?: (records: {
    content: ContentSelect<TContent>;
    root: ContentSelect<TRoot>;
  }) => string;
}

/**
 * Tells the submitter of a moderated create or edit what a moderator decided.
 * Delivered whether or not the record is public, but only to the submitter.
 */
export interface ContentModerationDecisionPreset<
  TContent,
  TRoot,
> extends ContentNotificationPresetBase {
  /** Which decisions notify. Defaults to both. */
  decisions?: readonly ContentModerationDecisionStatus[];
  /**
   * API message keys. Titles receive `{title}`, `{kind}` (`create` or `edit`,
   * for an ICU `select`) and, for a rejection, `{reason}` (empty when the
   * moderator gave none).
   */
  messages: {
    approved: string;
    description?: string;
    label: string;
    rejected: string;
  };
  preset: "moderationDecision";
  /**
   * Where the notification leads, or `null` for no link. A rejected create is
   * not public, so send the submitter somewhere they can open - not to an
   * anchor that is missing from the public page.
   */
  target: (args: {
    content: ContentSelect<TContent>;
    decision: ContentModerationDecision;
    root: ContentSelect<TRoot> | null;
  }) => null | string;
  /** The `{title}` the messages receive. Defaults to the root's, then the record's, `admin.titleField`. */
  title?: (records: {
    content: ContentSelect<TContent>;
    root: ContentSelect<TRoot> | null;
  }) => string;
}

/**
 * Tells moderators that a new record or a proposed edit waits for them in the
 * Moderator CP approval queue, and links to the submission there.
 *
 * Only moderators who may decide it hear about it: those whose `can_approve`
 * for the content type covers the container the record is filed in - own and
 * role grants, the container, a subtree or all resources, and root roles,
 * exactly as the queue and the decision check them. The submitter is never
 * told about their own submission. Access is checked again on delivery and
 * whenever the inbox loads, and the item leaves every inbox once the
 * submission is decided, replaced or cancelled.
 *
 * The text names no title or body, so nothing about the content stays behind
 * in an inbox after a moderator loses access.
 */
export interface ContentApprovalPendingPreset extends ContentNotificationPresetBase {
  /**
   * Preferences group. Defaults to `"moderation"`, so moderators find it apart
   * from member notifications.
   */
  category?: string;
  /**
   * API message keys. `pending` receives `{kind}` (`create` or `edit`, for an
   * ICU `select`) and `{container}`, the name of the container the record is
   * filed in.
   */
  messages: {
    description?: string;
    label: string;
    pending: string;
  };
  preset: "approvalPending";
}

/**
 * Tells members who follow a container - a forum, a blog category - that a
 * record was first published in it. Only that container's followers: a
 * follow of a parent does not cover its subcontainers. The record's author
 * and whoever published it are never told; every follower gets their saved
 * delivery. Like `threadReply`, the record must still be public and readable
 * by the recipient when it is delivered and whenever the inbox loads.
 *
 * The content type files records with `field.container()` into a collection
 * declared with `follow: true`. Followers are walked a page at a time, so a
 * busy container never loads its whole audience at once.
 */
export interface ContentContainerPublicationPreset<
  TContent,
> extends ContentNotificationPresetBase {
  /**
   * API message keys. `published` receives `{actor}` (the record's author, or
   * a fallback name), `{title}` and `{container}` (the container's name).
   */
  messages: {
    description?: string;
    label: string;
    published: string;
  };
  preset: "containerPublication";
  recipients: {
    /** The content type's author field: shown as the actor, never notified. */
    authorField: ContentNotificationUserField<TContent>;
  };
  /** The same-site path the notification opens, such as the record's page. */
  target: (records: { content: ContentSelect<TContent> }) => string;
  /** The `{title}` the message receives. Defaults to `admin.titleField`. */
  title?: (records: { content: ContentSelect<TContent> }) => string;
}

/**
 * Tells members who follow the record's author (a member follow, from their
 * profile) that the author first published something. Each author's
 * followers get their saved follow delivery; a follower of several authors
 * hears once, about the first of them they follow. A member who follows the
 * record's container too, with a follow that notifies, gets only the
 * `containerPublication` notification. The author and whoever published it
 * are never told. Like the other presets, the record must still be public
 * and readable by the recipient when it is delivered and whenever the inbox
 * loads.
 *
 * Followers are walked a page at a time, so a popular author never loads
 * their whole audience at once.
 */
export interface ContentAuthorPublicationPreset<
  TContent,
> extends ContentNotificationPresetBase {
  /**
   * Preferences group. Defaults to `"follows"`, beside "New followers", so
   * members find what people they follow publish in one place.
   */
  category?: string;
  /**
   * API message keys. `published` receives `{actor}` (the followed author,
   * or a fallback name) and `{title}`.
   */
  messages: {
    description?: string;
    label: string;
    published: string;
  };
  preset: "authorPublication";
  recipients: {
    /**
     * The content type's author field: a shared `field.user()`, to-one or
     * to-many (several authors, in their stored order).
     */
    authorField: ContentNotificationPeopleField<TContent>;
  };
  /** The same-site path the notification opens, such as the record's page. */
  target: (records: { content: ContentSelect<TContent> }) => string;
  /** The `{title}` the message receives. Defaults to `admin.titleField`. */
  title?: (records: { content: ContentSelect<TContent> }) => string;
}

/**
 * The escape hatch: an existing notification type, published on a supported
 * trigger with your own recipients and data. Callbacks may run more than once
 * for one operation (the worker retries), so keep them side-effect free.
 *
 * Give the type `access: contentNotificationAccess({ content, policy })` and
 * spread `contentNotificationRefs(context)` into `data`, so core rechecks the
 * record at delivery, before each email and whenever the inbox loads. Without
 * that, the type's own `access` (or none) is all that applies.
 *
 * Deduplication is fixed by the trigger: once per record for
 * `firstPublication`, once per submission for `moderationDecision`.
 */
export interface ContentCustomNotificationRule<TContent, TRoot, TData> {
  /** Let the actor receive their own notification. Defaults to `false`. */
  allowSelf?: boolean;
  /** Builds `data` for the type's `schema`. Must not have side effects. */
  data: (context: ContentNotificationContext<TContent, TRoot>) => TData;
  on: ContentCustomNotificationTrigger;
  /** Candidate recipients. `null`s, duplicates and the actor are dropped. */
  recipients: (
    context: ContentNotificationContext<TContent, TRoot>,
  ) =>
    | Promise<readonly (null | number | undefined)[]>
    | readonly (null | number | undefined)[];
  /**
   * A type built with `buildNotificationType()`. It is registered for you;
   * listing it in `notificationTypes` as well is fine.
   */
  type: NotificationTypeDefinition<TData>;
}

export type ContentNotificationRuleInput<TContent, TRoot, TData = unknown> =
  | ContentApprovalPendingPreset
  | ContentAuthorPublicationPreset<TContent>
  | ContentContainerPublicationPreset<TContent>
  | ContentCustomNotificationRule<TContent, TRoot, TData>
  | ContentModerationDecisionPreset<TContent, TRoot>
  | ContentThreadReplyPreset<TContent, TRoot>;

/** A per-recipient filter on top of a preset's built-in access policy. */
export type ContentNotificationAccessFilter = (args: {
  c: Context<EnvVitNode>;
  /** The record the notification is about. */
  contentId: string;
  /** The thread's root, when there is one. */
  rootId: null | string;
  userIds: number[];
}) => number[] | Promise<number[]>;

type ContentNotificationRow = Record<string, unknown>;

/** {@link ContentNotificationContext} as the worker builds it, before typing. */
export interface ContentNotificationRuntimeContext {
  actorId: null | number;
  c: Context<EnvVitNode>;
  content: ContentNotificationRow;
  contentTypeId: string;
  decision: ContentModerationDecision | null;
  parent: ContentNotificationRow | null;
  root: ContentNotificationRow | null;
  trigger: ContentNotificationTrigger;
}

/** One rule after {@link buildContentNotifications} has resolved it. */
export type ResolvedContentNotificationRule =
  | {
      allowSelf: boolean;
      data: (context: ContentNotificationRuntimeContext) => unknown;
      key: string;
      kind: "custom";
      on: ContentCustomNotificationTrigger;
      recipients: (
        context: ContentNotificationRuntimeContext,
      ) =>
        | Promise<readonly (null | number | undefined)[]>
        | readonly (null | number | undefined)[];
      type: AnyNotificationTypeDefinition;
    }
  | {
      authorField: string;
      /** `true` for a to-many author field, read from its junction table. */
      authorsMultiple: boolean;
      key: string;
      kind: "authorPublication";
      on: "firstPublication";
      target: (records: { content: ContentNotificationRow }) => string;
      title?: (records: { content: ContentNotificationRow }) => string;
      type: NotificationTypeDefinition<ContentAuthorPublicationNotificationData>;
    }
  | {
      authorField: string;
      /** The followed collection's id: follows are stored under it. */
      containerDefinitionId: string;
      /** The content type's `field.container()`. */
      containerField: string;
      key: string;
      kind: "containerPublication";
      on: "firstPublication";
      target: (records: { content: ContentNotificationRow }) => string;
      title?: (records: { content: ContentNotificationRow }) => string;
      type: NotificationTypeDefinition<ContentContainerPublicationNotificationData>;
    }
  | {
      authorField: string;
      key: string;
      kind: "threadReply";
      on: "firstPublication";
      parentAuthor: boolean;
      rootAuthorField: null | string;
      /** Followers of the root hear about it too. */
      rootFollowers: boolean;
      target: (records: {
        content: ContentNotificationRow;
        parent: ContentNotificationRow | null;
        root: ContentNotificationRow;
      }) => string;
      title?: (records: {
        content: ContentNotificationRow;
        root: ContentNotificationRow;
      }) => string;
      type: NotificationTypeDefinition<ContentThreadNotificationData>;
    }
  | {
      decisions: readonly ContentModerationDecisionStatus[];
      key: string;
      kind: "moderationDecision";
      on: "moderationDecision";
      target: (args: {
        content: ContentNotificationRow;
        decision: ContentModerationDecision;
        root: ContentNotificationRow | null;
      }) => null | string;
      title?: (records: {
        content: ContentNotificationRow;
        root: ContentNotificationRow | null;
      }) => string;
      type: NotificationTypeDefinition<ContentModerationNotificationData>;
    }
  | {
      key: string;
      kind: "approvalPending";
      on: "approvalSubmitted";
      type: NotificationTypeDefinition<ContentApprovalPendingNotificationData>;
    };

type ResolvedRule<TKind extends ResolvedContentNotificationRule["kind"]> =
  Extract<ResolvedContentNotificationRule, { kind: TKind }>;

/** What {@link buildContentNotifications} returns. Register it in `buildApiPlugin({ contentNotifications })`. */
export interface ContentNotificationsConfig<
  TContent extends AnyContentTypeDefinition = AnyContentTypeDefinition,
> {
  /** Extra per-recipient filter applied by every preset rule. */
  access?: ContentNotificationAccessFilter;
  content: TContent;
  /** The notification types the rules publish, registered with the plugin. */
  notificationTypes: AnyNotificationTypeDefinition[];
  root: AnyContentTypeDefinition | null;
  rules: ResolvedContentNotificationRule[];
}

const MAX_TEXT = 300;

/** Stored data of a `threadReply` notification. */
export interface ContentThreadNotificationData {
  contentId: string;
  contentTypeId: string;
  /**
   * When the comment first became public (ISO 8601), for a rule with
   * `rootFollowers`: only follows started before it count. Events stored
   * before follows existed have none and reach direct recipients only.
   */
  followSince?: string;
  parentId: null | string;
  /** `followed`: the recipient hears about it only because they follow the root. */
  relation: "comment" | "followed" | "reply";
  rootId: string;
  target: string;
  title: string;
}

/** Stored data of a `moderationDecision` notification. */
export interface ContentModerationNotificationData {
  contentId: string;
  contentTypeId: string;
  decision: ContentModerationDecisionStatus;
  kind: ContentSubmissionKind;
  reason: null | string;
  rootId: null | string;
  submissionId: number;
  target: null | string;
  title: string;
}

/** Stored data of an `approvalPending` notification. */
export interface ContentApprovalPendingNotificationData {
  /** The container's name when the notification was published. */
  container: string;
  contentId: string;
  contentTypeId: string;
  kind: ContentSubmissionKind;
  /** The thread's root, so deleting it removes the notification too. */
  rootId: null | string;
  submissionId: number;
}

/** Stored data of a `containerPublication` notification. */
export interface ContentContainerPublicationNotificationData {
  /** The container's name when the notification was published. */
  container: string;
  containerId: string;
  contentId: string;
  contentTypeId: string;
  /** When the record first became public: only follows started before it count. */
  followSince: string;
  /** Always `null`: the record is not a reply. Read by the access policy. */
  rootId: null;
  target: string;
  title: string;
}

/** Stored data of an `authorPublication` notification. */
export interface ContentAuthorPublicationNotificationData {
  /** The followed author the recipients heard about it through. */
  authorId: number;
  contentId: string;
  contentTypeId: string;
  /** When the record first became public: only follows started before it count. */
  followSince: string;
  /** Always `null`: the record is not a reply. Read by the access policy. */
  rootId: null;
  target: string;
  title: string;
}

/** Where an `approvalPending` notification leads: the submission in the Moderator CP. */
export const contentApprovalPendingTarget = (submissionId: number): string =>
  `/modcp/approvals/${submissionId}`;

const threadDataSchema: z.ZodType<ContentThreadNotificationData> = z.object({
  contentId: z.string().min(1).max(64),
  contentTypeId: z.string().min(1).max(100),
  followSince: z.iso.datetime().optional(),
  parentId: z.string().min(1).max(64).nullable(),
  relation: z.enum(["comment", "followed", "reply"]),
  rootId: z.string().min(1).max(64),
  target: z.string().min(1).max(2048),
  title: z.string().max(MAX_TEXT),
});

const moderationDataSchema: z.ZodType<ContentModerationNotificationData> =
  z.object({
    contentId: z.string().min(1).max(64),
    contentTypeId: z.string().min(1).max(100),
    decision: z.enum(["approved", "rejected"]),
    kind: z.enum(["create", "edit"]),
    reason: z.string().max(2000).nullable(),
    rootId: z.string().min(1).max(64).nullable(),
    submissionId: z.number().int().positive(),
    target: z.string().min(1).max(2048).nullable(),
    title: z.string().max(MAX_TEXT),
  });

const approvalPendingDataSchema: z.ZodType<ContentApprovalPendingNotificationData> =
  z.object({
    container: z.string().max(MAX_TEXT),
    contentId: z.string().min(1).max(64),
    contentTypeId: z.string().min(1).max(100),
    kind: z.enum(["create", "edit"]),
    rootId: z.string().min(1).max(64).nullable(),
    submissionId: z.number().int().positive(),
  });

const containerPublicationDataSchema: z.ZodType<ContentContainerPublicationNotificationData> =
  z.object({
    container: z.string().max(MAX_TEXT),
    containerId: z.string().min(1).max(64),
    contentId: z.string().min(1).max(64),
    contentTypeId: z.string().min(1).max(100),
    followSince: z.iso.datetime(),
    rootId: z.null(),
    target: z.string().min(1).max(2048),
    title: z.string().max(MAX_TEXT),
  });

const authorPublicationDataSchema: z.ZodType<ContentAuthorPublicationNotificationData> =
  z.object({
    authorId: z.number().int().positive(),
    contentId: z.string().min(1).max(64),
    contentTypeId: z.string().min(1).max(100),
    followSince: z.iso.datetime(),
    rootId: z.null(),
    target: z.string().min(1).max(2048),
    title: z.string().max(MAX_TEXT),
  });

/** Cuts a value to what a notification stores. */
export const contentNotificationText = (value: unknown): string =>
  typeof value === "string" ? value.slice(0, MAX_TEXT) : "";

const userFieldIssue = (
  definition: AnyContentTypeDefinition,
  name: string,
): null | string => {
  const field = (definition.fields as Record<string, unknown>)[name] as
    | undefined
    | { kind?: string; localized?: boolean; multiple?: boolean };
  if (!field) return `"${definition.id}" has no field "${name}"`;
  if (field.kind !== "user" || field.multiple || field.localized) {
    return `"${definition.id}.${name}" must be a to-one, shared \`field.user()\``;
  }

  return null;
};

const presetDefaults = (
  preset: ContentNotificationPresetBase,
): {
  defaults: { email: NotificationEmailMode; inApp: boolean };
  email: boolean;
} => {
  const email = preset.defaults?.email ?? "none";

  return {
    defaults: { email, inApp: preset.defaults?.inApp ?? true },
    email: preset.email === true || email !== "none",
  };
};

// A declaration, not an arrow: only those narrow the caller's types after `never`.
function fail(contentTypeId: string, message: string): never {
  throw new ContentEngineError(`Content notifications: ${message}`, {
    contentTypeId,
  });
}

/**
 * Turns Content Engine operations into notifications through the core
 * notification system: types, preferences, AdminCP policies, inbox, email and
 * digests all come from there. Register the result in
 * `buildApiPlugin({ contentNotifications: [...] })`. Server-only.
 *
 * Each rule becomes one notification type, registered for you. When a
 * matching operation commits, a durable intent is stored in the same
 * transaction; a background worker resolves recipients, rechecks visibility
 * and publishes exactly once per operation, however often it is retried.
 *
 * Presets cover the standard cases: `threadReply` for comments and replies,
 * `containerPublication` for followers of the container a record is filed in,
 * `authorPublication` for members who follow the record's author,
 * `moderationDecision` for approval and rejection, `approvalPending` for the
 * moderators who may approve a waiting submission. A rule with `type` is the
 * custom escape hatch.
 *
 * @throws {ContentEngineError} For an author field that is not a to-one
 * `field.user()`, a `threadReply` rule on a content type without `thread` or
 * without `root`, `rootFollowers` on a root that is not the thread's root or
 * has no `follow`, or without `messages.followed`, a `containerPublication`
 * rule on a content type without a `field.container()` whose collection has
 * `follow`, an `authorPublication` author field that is not a shared
 * `field.user()`, duplicate ids, or an empty `rules`.
 * @throws {NotificationRegistryError} For an invalid `id` or `category`.
 *
 * @example
 * ```ts
 * import { buildContentNotifications } from "@vitnode/api/content/server";
 *
 * import { articleContentType } from "@/content/article";
 * import { commentContentType } from "@/content/comment";
 *
 * export const commentNotifications = buildContentNotifications({
 *   content: commentContentType,
 *   root: articleContentType,
 *   rules: {
 *     replies: {
 *       id: "newsroom.comment_reply",
 *       preset: "threadReply",
 *       recipients: { authorField: "author", rootAuthorField: "author" },
 *       messages: {
 *         label: "newsroom.notifications.comment_reply.label",
 *         comment: "newsroom.notifications.comment_reply.comment",
 *         reply: "newsroom.notifications.comment_reply.reply",
 *       },
 *       target: ({ root, content }) =>
 *         `/news/${root.slug}#comment-${content.id}`,
 *     },
 *   },
 * });
 * ```
 */
export function buildContentNotifications<
  TContent extends AnyContentTypeDefinition,
  TRoot extends AnyContentTypeDefinition = AnyContentTypeDefinition,
  TRules extends Record<string, unknown> = Record<string, unknown>,
>(config: {
  /**
   * Narrows who may see every preset notification, on top of the built-in
   * policy - for content your plugin restricts to some members. Return the
   * allowed ids; answer the whole batch with one query.
   */
  access?: ContentNotificationAccessFilter;
  /** The content type whose operations notify. */
  content: TContent;
  /**
   * The thread's root content type (the target of `thread.root`). Required
   * for `threadReply`; optional otherwise, to load the root for targets.
   */
  root?: TRoot;
  /** Keyed for readability only - persisted ids come from each rule's `id`. */
  rules: {
    [K in keyof TRules]: ContentNotificationRuleInput<
      TContent,
      TRoot,
      TRules[K]
    >;
  };
}): ContentNotificationsConfig<TContent> {
  const { content, root = null } = config;
  const entries = Object.entries(config.rules) as [
    string,
    ContentNotificationRuleInput<TContent, TRoot>,
  ][];
  if (entries.length === 0) fail(content.id, "`rules` is empty.");

  if (root?.id === content.id) {
    fail(content.id, "`root` must be another content type.");
  }

  const seen = new Set<string>();
  const notificationTypes: AnyNotificationTypeDefinition[] = [];
  const rules: ResolvedContentNotificationRule[] = [];

  const register = (key: string, type: AnyNotificationTypeDefinition) => {
    if (seen.has(type.id)) {
      fail(
        content.id,
        `rule "${key}" reuses the notification id "${type.id}". Every rule needs its own id.`,
      );
    }
    seen.add(type.id);
    notificationTypes.push(type);
  };

  for (const [key, rule] of entries) {
    if ("type" in rule) {
      register(key, rule.type);
      rules.push({
        allowSelf: rule.allowSelf ?? false,
        data: rule.data as ResolvedRule<"custom">["data"],
        key,
        kind: "custom",
        on: rule.on,
        recipients: rule.recipients as ResolvedRule<"custom">["recipients"],
        type: rule.type,
      });
      continue;
    }

    const { defaults, email } = presetDefaults(rule);

    if (rule.preset === "approvalPending") {
      const { messages } = rule;
      const type =
        buildNotificationType<ContentApprovalPendingNotificationData>({
          access: contentNotificationAccess({
            content,
            filter: config.access,
            policy: "approval",
          }),
          category: rule.category ?? "moderation",
          defaults,
          description: messages.description,
          email,
          icon: rule.icon ?? "hourglass",
          id: rule.id,
          label: messages.label,
          present: ({ data, t }) => ({
            target: contentApprovalPendingTarget(data.submissionId),
            title: t(messages.pending, {
              container: data.container,
              kind: data.kind,
            }),
          }),
          schema: approvalPendingDataSchema,
          subjectType: content.id,
          version: 1,
        });
      register(key, type);
      rules.push({
        key,
        kind: "approvalPending",
        on: "approvalSubmitted",
        type,
      });
      continue;
    }

    if (rule.preset === "authorPublication") {
      const field = (content.fields as Record<string, unknown>)[
        rule.recipients.authorField
      ] as
        | undefined
        | { kind?: string; localized?: boolean; multiple?: boolean };
      if (field?.kind !== "user" || field.localized) {
        fail(
          content.id,
          `rule "${key}": "${content.id}.${rule.recipients.authorField}" must be a shared \`field.user()\`.`,
        );
      }

      const { messages } = rule;
      const type =
        buildNotificationType<ContentAuthorPublicationNotificationData>({
          access: contentNotificationAccess({
            content,
            filter: config.access,
            policy: "content",
          }),
          category: rule.category ?? "follows",
          defaults,
          description: messages.description,
          email,
          follow: ({ data }) => ({
            contentTypeId: MEMBER_FOLLOW_CONTEXT_TYPE,
            itemId: String(data.authorId),
            only: true,
            since: new Date(data.followSince),
          }),
          icon: rule.icon ?? "user-pen",
          id: rule.id,
          label: messages.label,
          present: ({ actors, data, t }) => ({
            target: data.target,
            title: t(messages.published, {
              actor: actors[0]?.name ?? t("core.notifications.someone"),
              title: data.title,
            }),
          }),
          schema: authorPublicationDataSchema,
          subjectType: content.id,
          version: 1,
        });
      register(key, type);
      rules.push({
        authorField: rule.recipients.authorField,
        authorsMultiple: field.multiple === true,
        key,
        kind: "authorPublication",
        on: "firstPublication",
        target: rule.target as ResolvedRule<"authorPublication">["target"],
        title: rule.title as ResolvedRule<"authorPublication">["title"],
        type,
      });
      continue;
    }

    const category = rule.category ?? "content";

    if (rule.preset === "containerPublication") {
      const container = contentContainerFieldOf(content);
      if (!container) {
        fail(
          content.id,
          `rule "${key}" uses "containerPublication", which needs a \`field.container()\` on the content type.`,
        );
      }
      const collection = container.field.definition;
      if (!collection.follow.enabled) {
        fail(
          content.id,
          `rule "${key}" uses "containerPublication", so the container collection "${collection.id}" needs \`follow: true\`.`,
        );
      }
      const issue = userFieldIssue(content, rule.recipients.authorField);
      if (issue) fail(content.id, `rule "${key}": ${issue}.`);

      const { messages } = rule;
      const type =
        buildNotificationType<ContentContainerPublicationNotificationData>({
          access: contentNotificationAccess({
            content,
            filter: config.access,
            policy: "content",
          }),
          category,
          defaults,
          description: messages.description,
          email,
          follow: ({ data }) => ({
            contentTypeId: collection.id,
            itemId: data.containerId,
            only: true,
            since: new Date(data.followSince),
          }),
          icon: rule.icon ?? "bell-plus",
          id: rule.id,
          label: messages.label,
          present: ({ actors, data, t }) => ({
            target: data.target,
            title: t(messages.published, {
              actor: actors[0]?.name ?? t("core.notifications.someone"),
              container: data.container,
              title: data.title,
            }),
          }),
          schema: containerPublicationDataSchema,
          subjectType: content.id,
          version: 1,
        });
      register(key, type);
      rules.push({
        authorField: rule.recipients.authorField,
        containerDefinitionId: collection.id,
        containerField: container.name,
        key,
        kind: "containerPublication",
        on: "firstPublication",
        target: rule.target as ResolvedRule<"containerPublication">["target"],
        title: rule.title as ResolvedRule<"containerPublication">["title"],
        type,
      });
      continue;
    }

    if (rule.preset === "threadReply") {
      if (!content.thread.enabled) {
        fail(
          content.id,
          `rule "${key}" uses "threadReply", which needs \`thread\` on the content type.`,
        );
      }
      if (!root) {
        fail(
          content.id,
          `rule "${key}" uses "threadReply", so pass the thread's root content type as \`root\`.`,
        );
      }

      const rootFollowers = rule.recipients.rootFollowers === true;
      if (rootFollowers) {
        if (!root?.follow.enabled) {
          fail(
            content.id,
            `rule "${key}" sets \`recipients.rootFollowers\`, so the root "${root?.id}" needs \`follow: true\`.`,
          );
        }
        const threadRoot = content.thread.enabled
          ? content.fields[content.thread.rootField]
          : undefined;
        const threadRootId =
          threadRoot?.kind === "relation" ? threadRoot.target().id : undefined;
        if (threadRootId !== root?.id) {
          fail(
            content.id,
            `rule "${key}" sets \`recipients.rootFollowers\` on "${root?.id}", but \`thread.root\` points at "${threadRootId}".`,
          );
        }
        if (!rule.messages.followed) {
          fail(
            content.id,
            `rule "${key}" sets \`recipients.rootFollowers\`, so it needs \`messages.followed\`.`,
          );
        }
      }

      const issues = [
        userFieldIssue(content, rule.recipients.authorField),
        rule.recipients.rootAuthorField === undefined || !root
          ? null
          : userFieldIssue(root, rule.recipients.rootAuthorField),
      ].filter(issue => issue !== null);
      if (issues.length > 0) {
        fail(content.id, `rule "${key}": ${issues.join("; ")}.`);
      }

      const { messages } = rule;
      const type = buildNotificationType<ContentThreadNotificationData>({
        access: contentNotificationAccess({
          content,
          filter: config.access,
          policy: "content",
        }),
        category,
        defaults,
        description: messages.description,
        email,
        follow:
          rootFollowers && root
            ? ({ data }) =>
                data.followSince
                  ? {
                      contentTypeId: root.id,
                      itemId: data.rootId,
                      only: data.relation === "followed",
                      since: new Date(data.followSince),
                    }
                  : null
            : undefined,
        grouping: rule.grouping
          ? {
              key: ({ data }) => `${data.rootId}:${data.relation}`,
              windowMinutes: rule.grouping.windowMinutes,
            }
          : undefined,
        icon: rule.icon ?? "message-square-reply",
        id: rule.id,
        label: messages.label,
        present: ({ actors, data, t }) => ({
          target: data.target,
          title: t(
            data.relation === "reply"
              ? messages.reply
              : data.relation === "followed" && messages.followed
                ? messages.followed
                : messages.comment,
            {
              actor: actors[0]?.name ?? t("core.notifications.someone"),
              title: data.title,
            },
          ),
        }),
        schema: threadDataSchema,
        subjectType: content.id,
        version: 1,
      });
      register(key, type);
      rules.push({
        authorField: rule.recipients.authorField,
        key,
        kind: "threadReply",
        on: "firstPublication",
        parentAuthor: rule.recipients.parentAuthor ?? true,
        rootAuthorField: rule.recipients.rootAuthorField ?? null,
        rootFollowers,
        target: rule.target as ResolvedRule<"threadReply">["target"],
        title: rule.title as ResolvedRule<"threadReply">["title"],
        type,
      });
      continue;
    }

    const decisions = rule.decisions ?? ["approved", "rejected"];
    if (decisions.length === 0) {
      fail(content.id, `rule "${key}" has an empty \`decisions\`.`);
    }

    const { messages } = rule;
    const type = buildNotificationType<ContentModerationNotificationData>({
      access: contentNotificationAccess({
        content,
        filter: config.access,
        policy: "submission",
      }),
      category,
      defaults,
      description: messages.description,
      email,
      icon: rule.icon ?? "gavel",
      id: rule.id,
      label: messages.label,
      present: ({ data, t }) => ({
        target: data.target,
        title: t(
          data.decision === "approved" ? messages.approved : messages.rejected,
          { kind: data.kind, reason: data.reason ?? "", title: data.title },
        ),
      }),
      schema: moderationDataSchema,
      subjectType: content.id,
      version: 1,
    });
    register(key, type);
    rules.push({
      decisions,
      key,
      kind: "moderationDecision",
      on: "moderationDecision",
      target: rule.target as ResolvedRule<"moderationDecision">["target"],
      title: rule.title as ResolvedRule<"moderationDecision">["title"],
      type,
    });
  }

  return {
    ...(config.access ? { access: config.access } : {}),
    content,
    notificationTypes,
    root,
    rules,
  };
}

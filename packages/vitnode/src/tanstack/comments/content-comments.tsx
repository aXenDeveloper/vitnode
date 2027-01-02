import type { ContentActivityEntry } from "@vitnode/api/content/activity";
import type { ContentId } from "@vitnode/api/content/ids";

import {
  ArrowBendUpLeftIcon,
  ArrowClockwiseIcon,
  CaretDownIcon,
  ChatIcon,
  ChatTeardropTextIcon,
  EyeSlashIcon,
  LockIcon,
  PencilIcon,
  SignInIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  TrendUpIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { zodRichTextDocument } from "@vitnode/api/content/rich-text";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { AuthorAttribution } from "@/components/author-attribution";
import { DateFormat } from "@/components/date-format";
import { IgnoredContent } from "@/components/ignored-content";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserFormat } from "@/components/user-format";
import { useRevealHashTarget } from "@/hooks/use-reveal-hash-target";
import { useWindowVirtualList } from "@/hooks/use-window-virtual-list";
import { lineIcon } from "@/lib/line-icon";
import { LOGIN_PATH, returnToFor } from "@/tanstack/auth/redirects";
import {
  reactionsCatalogQueryOptions,
  ReactionsRequestError,
  reactionSummaryQueryOptions,
} from "@/tanstack/reactions/query";
import { ReactionBar } from "@/tanstack/reactions/reaction-bar";
import { reactionPoints } from "@/tanstack/reactions/reaction-points";

import type {
  AnyCommentsDisplay,
  CardThreadContextValue,
  CommentTreeNode,
  ContentCommentsDisplay,
} from "./card-thread";
import type { ContentCommentItemState } from "./item";
import type { ContentCommentNode } from "./thread";
import type { ContentCommentsController } from "./use-content-comments";

import { ContentAccessRequired } from "../content/access-required";
import {
  ContentRestrictionNotice,
  useIsPostingRestricted,
} from "../content/restriction";
import { ContentCommentsActivity, placeContentActivity } from "./activity";
import {
  contentCommentAttribution,
  contentCommentAuthor,
  contentCommentAuthorName,
} from "./author";
import {
  CardThreadContext,
  commentAnchorIdOf,
  CommentAvatar,
  ContentCommentCard,
  nodeTime,
  permalinkOf,
  readDate,
  recordField,
} from "./card-thread";
import { ContentCommentsClosedNote } from "./closed-note";
import {
  ContentCommentActions,
  ContentCommentComposer,
  openContentCommentComposer,
  preloadContentCommentComposer,
  useContentCommentItem,
} from "./item";
import { CommentReveal, CommentRevealPanel } from "./reveal";
import { ContentCommentsRoot, useContentCommentsContext } from "./root";
import {
  ContentCommentsSelection,
  ContentCommentsSelectToolbar,
} from "./selection";
import {
  CONTENT_COMMENT_SORTS,
  type ContentCommentSort,
  saveCommentSort,
  useSavedCommentSort,
} from "./sort-cookie";
import {
  CONTENT_COMMENT_ANCHOR_PREFIX,
  countContentCommentReplies,
} from "./thread";

const EDITED_AFTER_MS = 60_000;

export { CONTENT_COMMENT_ANCHOR_PREFIX };

export type { ContentCommentRenderState } from "./card-thread";
export type { ContentCommentsDisplay };

const CommentBody = ({ record }: { record: unknown }) => {
  const { comments } = useContentCommentsContext();
  const parsed = zodRichTextDocument.safeParse(
    recordField(record, comments.field),
  );

  return parsed.success ? (
    <RichTextContent
      className="text-foreground leading-relaxed text-pretty"
      content={parsed.data}
    />
  ) : null;
};

/**
 * The anonymous stand-in for a comment that was deleted, or hidden from this
 * reader, while it still had replies. Shows no text and no author.
 */
export const ContentCommentPlaceholder = ({
  className,
  node,
}: {
  className?: string;
  node: ContentCommentNode<unknown>;
}) => {
  const t = useTranslations("core.comments");
  const { deleted } = node;

  return (
    <div
      className={cn(
        "bg-muted/40 text-muted-foreground flex w-fit max-w-full flex-col gap-0.5 rounded-2xl rounded-ss-sm border border-dashed px-4 py-2.5",
        className,
      )}
    >
      <p className="flex min-w-0 items-center gap-1.5 text-sm leading-relaxed">
        <span className="font-medium">{t("placeholder.name")}</span>
        {deleted ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <time dateTime={deleted.createdAt}>
              <DateFormat date={deleted.createdAt} />
            </time>
          </span>
        ) : null}
      </p>
      <p className="leading-relaxed text-pretty">
        {deleted
          ? deleted.byAuthor
            ? t("placeholder.by_author")
            : t("placeholder.by_moderator")
          : t("removed")}
      </p>
    </div>
  );
};

/** Whether a comment changed long enough after it was published to say so. */
const isEditedLater = (
  publishedAt: ReturnType<typeof readDate>,
  updatedAt: ReturnType<typeof readDate>,
) =>
  publishedAt !== null &&
  updatedAt !== null &&
  new Date(updatedAt).getTime() - new Date(publishedAt).getTime() >
    EDITED_AFTER_MS;

/** Who wrote the comment and when, whether it was edited, and the plugin's badges. */
const CommentItemHeader = ({
  anchorId,
  authorId,
  node,
  options,
  person,
}: {
  anchorId: string;
  /** The id of the author's name, which labels the comment. */
  authorId: string;
  node: ContentCommentNode<unknown>;
  options: AnyCommentsDisplay;
  person: ReturnType<typeof contentCommentAuthor>;
}) => {
  const t = useTranslations("core.comments");
  const { record } = node;
  const publishedAt = readDate(record, "publishedAt");
  const date = publishedAt ?? readDate(record, "createdAt");
  const isEdited = isEditedLater(publishedAt, readDate(record, "updatedAt"));

  return (
    <header className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm leading-relaxed">
      <span className="min-w-0 truncate" id={authorId}>
        {options.render?.author ? (
          options.render.author(record)
        ) : person ? (
          <UserFormat
            className="text-foreground min-w-0 truncate"
            format
            link
            user={person}
          />
        ) : (
          <AuthorAttribution attribution={contentCommentAttribution(record)} />
        )}
      </span>
      {options.render?.authorMeta?.(record)}
      <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap">
        {date ? (
          <>
            <span aria-hidden="true">·</span>
            <a
              className="hover:text-foreground rounded-sm tabular-nums underline-offset-4 hover:underline"
              href={permalinkOf(options, anchorId)}
            >
              <time dateTime={new Date(date).toISOString()}>
                <DateFormat date={date} />
              </time>
              <span className="sr-only"> {t("permalink")}</span>
            </a>
          </>
        ) : null}
        {isEdited ? <span>· {t("edited_label")}</span> : null}
        {node.hidden ? (
          <span className="inline-flex items-center gap-1 font-medium">
            ·{" "}
            <EyeSlashIcon
              aria-hidden="true"
              className="size-3.5"
              weight="duotone"
            />
            {t("visibility.hidden_label")}
          </span>
        ) : null}
      </span>
      {options.render?.meta?.(record, { hidden: node.hidden })}
    </header>
  );
};

/** The row under the comment: reactions, **Reply**, the plugin's buttons, the menu. */
const CommentItemActions = ({
  item,
  node,
  options,
}: {
  item: ContentCommentItemState;
  node: ContentCommentNode<unknown>;
  options: AnyCommentsDisplay;
}) => {
  const t = useTranslations("core.comments");
  const { record } = node;

  return (
    <div className="flex flex-wrap items-center gap-1 ps-2">
      {options.render?.leading?.(record, { hidden: node.hidden })}
      {item.reactionTarget && !node.hidden ? (
        <ReactionBar className="me-1" target={item.reactionTarget} />
      ) : null}
      {item.canReply ? (
        <Button
          aria-expanded={item.isReplying}
          className="text-muted-foreground font-semibold"
          onClick={() => {
            if (item.isReplying) {
              item.setIsReplying(false);
            } else {
              void openContentCommentComposer(() => {
                item.setIsReplying(true);
              });
            }
          }}
          onFocus={preloadContentCommentComposer}
          onPointerEnter={preloadContentCommentComposer}
          size="sm"
          variant="ghost"
        >
          <ArrowBendUpLeftIcon aria-hidden="true" />
          {t("reply")}
        </Button>
      ) : null}
      {options.render?.actions?.(record, { hidden: node.hidden })}
      <ContentCommentActions item={item} node={node} />
    </div>
  );
};

/** The reply form, unfolding below the comment. */
const CommentItemReply = ({
  item,
  name,
  node,
}: {
  item: ContentCommentItemState;
  name: ReturnType<typeof contentCommentAuthorName>;
  node: ContentCommentNode<unknown>;
}) => {
  const t = useTranslations("core.comments");

  return (
    <CommentReveal className="-mt-2">
      {item.isReplying ? (
        <CommentRevealPanel className="pt-4" key="reply">
          <ContentCommentComposer
            autoFocus
            hideLabel
            label={t("form.answer_label", { name: name ?? t("someone") })}
            mode="create"
            onCancel={() => {
              item.setIsReplying(false);
            }}
            onDone={() => {
              item.setIsReplying(false);
            }}
            parentId={node.id}
            unavailable={item.isRemoved ? t("live.reply_removed") : undefined}
          />
        </CommentRevealPanel>
      ) : null}
    </CommentReveal>
  );
};

/**
 * One comment as the default section draws it: author, date, text and hidden
 * state, the **Reply** button, the actions menu, and the edit and reply forms
 * in place. A placeholder stands in for a removed comment.
 */
export const ContentCommentItem = <TRecord,>({
  display = {},
  highlighted = false,
  node,
}: {
  display?: ContentCommentsDisplay<TRecord>;
  /** Rings the comment a `#comment-...` link pointed to. */
  highlighted?: boolean;
  node: ContentCommentNode<TRecord>;
}) => {
  const t = useTranslations("core.comments");
  const item = useContentCommentItem(node);
  const options = display as AnyCommentsDisplay;
  const { record } = node;

  if (!record) {
    return <ContentCommentPlaceholder node={node} />;
  }

  const anchorId = commentAnchorIdOf(node, options) ?? "";
  const authorId = `${anchorId}-author`;
  const person = contentCommentAuthor(record);
  const name = contentCommentAuthorName(person);

  if (item.editing) {
    return (
      <ContentCommentComposer
        autoFocus
        editable={item.editing}
        id={node.id}
        label={t("form.edit_label")}
        mode="edit"
        onCancel={item.stopEditing}
        onDone={item.stopEditing}
        unavailable={item.isRemoved ? t("live.edit_removed") : undefined}
      />
    );
  }

  return (
    <IgnoredContent
      authorId={highlighted ? null : person?.id}
      className="min-w-0 flex-1 rounded-2xl border border-dashed px-4"
    >
      <div className="flex min-w-0 flex-1 gap-3">
        <CommentAvatar author={person} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <article
            aria-labelledby={authorId}
            className={cn(
              "flex w-fit max-w-full min-w-0 flex-col gap-0.5 rounded-2xl rounded-ss-sm px-4 py-2.5",
              node.hidden
                ? "bg-muted/40 border border-dashed"
                : "bg-card text-card-foreground border",
              highlighted && "ring-primary/50 ring-2",
            )}
          >
            <CommentItemHeader
              anchorId={anchorId}
              authorId={authorId}
              node={node}
              options={options}
              person={person}
            />
            <div className={cn(node.hidden && "opacity-70")}>
              {options.render?.body ? (
                options.render.body(record)
              ) : (
                <CommentBody record={record} />
              )}
            </div>
            {node.hidden && node.hiddenReason ? (
              <p className="text-muted-foreground border-t border-dashed pt-1.5 text-sm leading-relaxed text-pretty">
                {t("visibility.hidden_reason", { reason: node.hiddenReason })}
              </p>
            ) : null}
          </article>

          <CommentItemActions item={item} node={node} options={options} />

          <CommentItemReply item={item} name={name} node={node} />
        </div>
      </div>
    </IgnoredContent>
  );
};

const COMMENT_SKELETON_KEYS = ["first", "second", "third"];

const CommentsSkeleton = ({ label }: { label: string }) => (
  <div aria-busy="true" className="flex flex-col gap-4">
    <span className="sr-only" role="status">
      {label}
    </span>
    {COMMENT_SKELETON_KEYS.map(key => (
      <div
        aria-hidden="true"
        className="flex flex-col gap-3 rounded-lg border p-4"
        key={key}
      >
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <Skeleton className="h-4 w-full max-w-md" />
        <Skeleton className="h-4 w-2/3 max-w-sm" />
      </div>
    ))}
  </div>
);

/**
 * **Load more comments**, shown while more top-level comments wait on the
 * server. Tells the reader when loading failed.
 */
export const ContentCommentsLoadMore = ({
  className,
}: {
  className?: string;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  if (!comments.hasMore) return null;

  return (
    <Button
      className={cn("self-start", className)}
      isLoading={comments.isLoadingMore}
      onClick={async () => {
        if (!(await comments.loadMore())) {
          toast.error(t("load_failed.title"), {
            description: t("load_failed.desc"),
          });
        }
      }}
      variant="outline"
    >
      <CaretDownIcon aria-hidden="true" />
      {t("load_more")}
    </Button>
  );
};

/**
 * The divider above the first comment that other people posted while the
 * thread was open, such as "2 new comments", in the primary color. Renders a
 * list item, so place it inside the thread's `<ol>` right before that
 * comment; renders nothing when there are no new comments.
 *
 * @example
 * ```tsx
 * {comments.tree.map(node => (
 *   <React.Fragment key={String(node.id)}>
 *     {node.id === comments.newCommentIds[0] ? <ContentCommentsNewSeparator /> : null}
 *     <CommentBranch node={node} />
 *   </React.Fragment>
 * ))}
 * ```
 */
export const ContentCommentsNewSeparator = ({
  className,
  ...props
}: Omit<React.ComponentProps<"li">, "children">) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const count = comments.newCommentIds.length;
  if (count === 0) return null;

  return (
    <li {...props} className={cn("flex items-center gap-2", className)}>
      <span aria-hidden="true" className="bg-primary/60 h-px min-w-0 flex-1" />
      <span className="border-primary/60 bg-background text-primary shrink-0 rounded-full border px-3 py-1 text-sm font-semibold tabular-nums">
        {t("live.new_count", { count })}
      </span>
      <span aria-hidden="true" className="bg-primary/60 h-px min-w-0 flex-1" />
    </li>
  );
};

/**
 * The **Unread comments** line above the first conversation holding a
 * comment in `unreadCommentIds`, in the primary color. Renders a list item,
 * so place it inside the thread's `<ol>` right before that conversation;
 * renders nothing when nothing is unread. The default section draws it only
 * while sorted oldest first, where everything new sits below it.
 *
 * @example
 * ```tsx
 * {comments.tree.map(node => (
 *   <React.Fragment key={String(node.id)}>
 *     {node.id === firstUnreadId ? <ContentCommentsUnreadSeparator /> : null}
 *     <CommentBranch node={node} />
 *   </React.Fragment>
 * ))}
 * ```
 */
export const ContentCommentsUnreadSeparator = ({
  className,
  ...props
}: Omit<React.ComponentProps<"li">, "children">) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  if (comments.unreadCommentIds.length === 0) return null;

  return (
    <li {...props} className={cn("flex items-center gap-4", className)}>
      <span
        aria-hidden="true"
        className="bg-primary h-0.5 min-w-0 flex-1 rounded-full"
      />
      <span className="text-primary shrink-0 text-sm leading-relaxed font-semibold">
        {t("unread")}
      </span>
      <span
        aria-hidden="true"
        className="bg-primary h-0.5 min-w-0 flex-1 rounded-full"
      />
    </li>
  );
};

/**
 * The live state of the thread, for a section that renders its own layout:
 * a polite screen reader announcement when other people's comments were
 * added, and a notice with **Try again** when a background refresh failed -
 * the comments on screen stay. Renders nothing visible while there is
 * nothing to say.
 */
export const ContentCommentsLiveStatus = ({
  className,
}: {
  className?: string;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const [isRetrying, setIsRetrying] = React.useState(false);
  const newCount = comments.newCommentIds.length;
  const announcement = [
    newCount > 0 ? t("live.new_count", { count: newCount }) : null,
    comments.refreshError ? t("live.refresh_failed") : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {/* Always mounted, so a screen reader hears what is added to it. */}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {comments.refreshError ? (
        <div className={cn("flex flex-wrap items-center gap-3", className)}>
          <p
            aria-hidden="true"
            className="text-muted-foreground text-sm leading-relaxed text-pretty"
          >
            {t("live.refresh_failed")}
          </p>
          <Button
            isLoading={isRetrying || comments.isRefreshing}
            onClick={async () => {
              setIsRetrying(true);
              try {
                await comments.retryRefresh();
              } finally {
                setIsRetrying(false);
              }
            }}
            size="sm"
            variant="ghost"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("live.retry")}
          </Button>
        </div>
      ) : null}
    </>
  );
};

const CommentsClosedNotice = ({ className }: { className?: string }) => {
  const t = useTranslations("core.comments");

  return (
    <div
      className={cn(
        "bg-card text-card-foreground flex min-w-0 items-start gap-3 rounded-2xl border p-4",
        className,
      )}
      role="status"
    >
      <LockIcon
        aria-hidden="true"
        className="text-muted-foreground mt-0.5 size-5 shrink-0"
        weight="duotone"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-semibold text-balance">{t("closed.title")}</h3>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("closed.desc")}
        </p>
      </div>
    </div>
  );
};

/** What a signed-out reader sees in the composer's place. */
const GuestPrompt = ({ className }: { className?: string }) => {
  const t = useTranslations("core.comments");
  const returnTo = useRouterState({
    select: state => returnToFor(state.location),
  });

  return (
    <div
      className={cn(
        "bg-card text-card-foreground flex min-w-0 flex-col items-start gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <p className="text-muted-foreground text-pretty">{t("compose.guest")}</p>
      <Link className={buttonVariants()} search={{ returnTo }} to={LOGIN_PATH}>
        <SignInIcon aria-hidden="true" />
        {t("compose.sign_in")}
      </Link>
    </div>
  );
};

type ComposerState = "closed" | "open" | "opening";

/** The field that opens the form, and the form in its place. */
const ComposerReveal = ({
  hideLabel,
  onStateChange,
  state,
}: {
  hideLabel: boolean;
  onStateChange: (state: ComposerState) => void;
  state: ComposerState;
}) => {
  const t = useTranslations("core.comments");
  const [formKey, setFormKey] = React.useState(0);

  return (
    <CommentReveal>
      {state === "closed" ? (
        <CommentRevealPanel key="field">
          <Button
            className="text-muted-foreground h-auto w-full justify-start py-3 font-normal"
            onClick={() => {
              void openContentCommentComposer(() => {
                onStateChange("opening");
              });
            }}
            onFocus={preloadContentCommentComposer}
            onPointerEnter={preloadContentCommentComposer}
            variant="outline"
          >
            <PencilIcon aria-hidden="true" weight="duotone" />
            {t("compose.open")}
          </Button>
        </CommentRevealPanel>
      ) : (
        <CommentRevealPanel key="form">
          <ContentCommentComposer
            autoFocus={state === "opening"}
            hideLabel={hideLabel}
            key={formKey}
            label={t("form.body_label")}
            mode="create"
            onCancel={() => {
              onStateChange("closed");
            }}
            onDone={() => {
              onStateChange("open");
              setFormKey(formKey + 1);
            }}
            parentId={null}
          />
        </CommentRevealPanel>
      )}
    </CommentReveal>
  );
};

/**
 * The new-comment card: the composer for a visitor who may comment (with a
 * "closed" line when they comment under a closed record as a moderator), a
 * "closed" note when the record is closed to them (nothing with
 * `hideClosedNotice`), the access notice when commenting is locked, a link to
 * sign in for a guest, or nothing when the thread has no `create`.
 */
export const ContentCommentsComposer = ({
  className,
  hideClosedNotice = false,
  hideLabel = false,
  onOpenChange,
  showTitle = true,
}: {
  className?: string;
  /**
   * Shows nothing instead of the "Comments are closed" note to visitors the
   * record is closed to. For pages that already mark it as closed.
   */
  hideClosedNotice?: boolean;
  hideLabel?: boolean;
  /** Called when the form opens and closes, also when it unmounts open. */
  onOpenChange?: (open: boolean) => void;
  showTitle?: boolean;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const [state, setState] = React.useState<ComposerState>("closed");
  const isRestricted = useIsPostingRestricted();
  const isOpen = state !== "closed";

  React.useEffect(() => {
    if (!isOpen) return;
    onOpenChange?.(true);

    return () => {
      onOpenChange?.(false);
    };
  }, [isOpen, onOpenChange]);

  if (!comments.features.create) return null;
  if (comments.closedToViewer || (hideClosedNotice && comments.closedPending)) {
    // Nothing holds the place while the permissions load: for most visitors
    // nothing follows. `ContentCommentsSection` keeps a late composer below.
    return hideClosedNotice ? null : (
      <CommentsClosedNotice className={className} />
    );
  }
  // Only while nothing is being written: an open form keeps its text and says
  // so itself.
  if (isRestricted && state === "closed") {
    return <ContentRestrictionNotice className={className} />;
  }
  // Until the session (or whether a closed record still takes this visitor's
  // comments) is known, a skeleton holds the composer's place.
  const isPending = comments.isSessionPending || comments.closedPending;
  if (!isPending && !comments.commentLocked && !comments.canComment) {
    return comments.userId === null ? (
      <GuestPrompt className={className} />
    ) : null;
  }

  return (
    <div
      className={cn(
        "bg-card text-card-foreground flex min-w-0 flex-col gap-3 rounded-2xl border p-4",
        className,
      )}
    >
      <h3 className={showTitle ? "font-semibold text-balance" : "sr-only"}>
        {t("compose.title")}
      </h3>
      <ContentCommentsClosedNote />
      {isPending ? (
        <Skeleton aria-hidden="true" className="h-12 w-full rounded-lg" />
      ) : comments.commentLocked ? (
        <ContentAccessRequired headingLevel="h3" kind="comment" />
      ) : (
        <ComposerReveal
          hideLabel={hideLabel}
          onStateChange={setState}
          state={state}
        />
      )}
    </div>
  );
};

type CommentSort = ContentCommentSort;

type PointTotals = ReadonlyMap<ContentId, number>;

const latestTime = (node: CommentTreeNode): number =>
  node.children.reduce(
    (latest, child) => Math.max(latest, latestTime(child)),
    nodeTime(node),
  );

const sortConversations = (
  nodes: readonly CommentTreeNode[],
  sort: CommentSort,
  points: PointTotals,
) => {
  if (nodes.length < 2) return [...nodes];
  // Read each subtree at most once per tie-breaker, only when needed.
  interface Rank {
    node: CommentTreeNode;
    replies?: number;
    time?: number;
  }
  const rank: Rank[] = nodes.map(node => ({ node }));
  const time = (entry: Rank) =>
    (entry.time ??=
      sort === "oldest" ? nodeTime(entry.node) : latestTime(entry.node));
  const replies = (entry: Rank) =>
    (entry.replies ??= countContentCommentReplies(entry.node));
  rank.sort((a, b) => {
    if (sort === "oldest") return time(a) - time(b);
    if (sort === "top") {
      return (
        (points.get(b.node.id) ?? 0) - (points.get(a.node.id) ?? 0) ||
        replies(b) - replies(a) ||
        time(b) - time(a)
      );
    }
    return time(b) - time(a);
  });

  return rank.map(entry => entry.node);
};

interface StableOrder {
  ids: readonly ContentId[];
  points: PointTotals;
  sort: CommentSort;
}

/**
 * The order on screen. A conversation that arrives later (a new page, a live
 * update) joins at the end - or the top for `newest` - instead of reshuffling
 * what the reader is looking at; a new sort or new points order everything
 * again.
 */
const useStableOrder = (
  tree: readonly CommentTreeNode[],
  sort: CommentSort,
  points: PointTotals,
): CommentTreeNode[] => {
  const sortIds = () =>
    sortConversations(tree, sort, points).map(node => node.id);
  const [order, setOrder] = React.useState<StableOrder>(() => ({
    ids: sortIds(),
    points,
    sort,
  }));
  const resorted = order.sort !== sort || order.points !== points;
  const ids = resorted ? sortIds() : order.ids;
  const byId = new Map(tree.map(node => [node.id, node]));
  const known = new Set(ids);
  const kept = ids.flatMap(id => byId.get(id) ?? []);
  const fresh = tree.filter(node => !known.has(node.id));
  if (!resorted && !fresh.length) return kept;

  const sorted = sortConversations(fresh, sort, points);
  const visible =
    sort === "newest" ? [...sorted, ...kept] : [...kept, ...sorted];
  setOrder({ ids: visible.map(node => node.id), points, sort });

  return visible;
};

/**
 * Each top-level comment's points from reactions, read when **Most points** is
 * picked. `cached` reads them from reactions a loader already warmed, so a
 * saved **Most points** renders ranked from the start; `undefined` when any
 * is missing.
 */
const usePointTotals = (tree: readonly CommentTreeNode[]) => {
  const queryClient = useQueryClient();
  const { comments } = useContentCommentsContext();

  const cached = (): PointTotals | undefined => {
    const catalog = queryClient.getQueryData(
      reactionsCatalogQueryOptions(comments.userId).queryKey,
    );
    if (!catalog) return undefined;
    const totals = new Map<ContentId, number>();
    for (const node of tree) {
      const target = node.record ? comments.reactionTarget(node.id) : null;
      if (!target) {
        totals.set(node.id, 0);
        continue;
      }
      const summary = queryClient.getQueryData(
        reactionSummaryQueryOptions(target, comments.userId).queryKey,
      );
      if (!summary) return undefined;
      totals.set(node.id, reactionPoints(summary, catalog));
    }

    return totals;
  };

  const load = async (): Promise<PointTotals> => {
    const catalog = await queryClient.query(
      reactionsCatalogQueryOptions(comments.userId),
    );
    const totals = await Promise.all(
      tree.map(async node => {
        const target = node.record ? comments.reactionTarget(node.id) : null;
        if (!target) return [node.id, 0] as const;
        try {
          const summary = await queryClient.query(
            reactionSummaryQueryOptions(target, comments.userId),
          );

          return [node.id, reactionPoints(summary, catalog)] as const;
        } catch (error) {
          // Removed since it loaded, so it has no points left to rank by.
          if (
            error instanceof ReactionsRequestError &&
            error.code === "not_found"
          ) {
            return [node.id, 0] as const;
          }

          throw error;
        }
      }),
    );

    return new Map<ContentId, number>(totals);
  };

  return { cached, load };
};

/** `false` on the first paint, so comments already there don't animate in. */
const useAnimateEntries = () => {
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setReady(true);
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  return ready;
};

/** A conversation card before it is measured: a short comment, no replies. */
const CONVERSATION_ESTIMATE_PX = 240;
const SEPARATOR_ESTIMATE_PX = 32;
/** Matches the list's `gap-4`. */
const ROW_GAP_PX = 16;
type ConversationRow =
  | { entries: ContentActivityEntry[]; kind: "activity" }
  | { kind: "conversation"; node: CommentTreeNode }
  | { kind: "separator" }
  | { kind: "unread" };

const ACTIVITY_ENTRY_ESTIMATE_PX = 44;

const containsAny = (node: CommentTreeNode, ids: Set<ContentId>): boolean =>
  ids.has(node.id) || node.children.some(child => containsAny(child, ids));

const containsAnchor = (
  node: CommentTreeNode,
  anchorId: string,
  display: AnyCommentsDisplay,
): boolean =>
  commentAnchorIdOf(node, display) === anchorId ||
  node.children.some(child => containsAnchor(child, anchorId, display));

/**
 * One conversation in the virtual list. Scrolling mounts a card again, so its
 * entry animation waits for the row's first frame: only comments that arrive
 * while the row is on screen animate in.
 */
const ConversationRowCard = ({
  node,
  ...props
}: Omit<React.ComponentProps<typeof ContentCommentCard>, "node"> & {
  node: CommentTreeNode;
}) => {
  const thread = React.use(CardThreadContext);
  const ready = useAnimateEntries();
  const value = React.useMemo<CardThreadContextValue | null>(
    () =>
      thread
        ? { ...thread, animateEntries: thread.animateEntries && ready }
        : null,
    [ready, thread],
  );

  return (
    <CardThreadContext value={value}>
      <ContentCommentCard node={node} {...props} />
    </CardThreadContext>
  );
};

const SORT_ANIMATION_ID = "vitnode-comments-sort";
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_IN_OUT = "cubic-bezier(0.645, 0.045, 0.355, 1)";

/** Conversations already on screen glide to the place a new sort gives them. */
const SORT_MOVE: KeyframeAnimationOptions = {
  duration: 300,
  easing: EASE_IN_OUT,
  id: SORT_ANIMATION_ID,
};
/** Conversations a new sort brings on screen fade in where they land. */
const SORT_ENTER: KeyframeAnimationOptions = {
  duration: 200,
  easing: EASE_OUT,
  id: SORT_ANIMATION_ID,
};
/** The composer arriving above the list (Newest). */
const COMPOSER_ENTER: KeyframeAnimationOptions = {
  duration: 250,
  easing: EASE_OUT,
};
/** The composer leaving the top: quicker than it came. */
const COMPOSER_EXIT: KeyframeAnimationOptions = {
  duration: 150,
  easing: EASE_OUT,
  fill: "forwards",
};

const sortRows = (list: HTMLElement) =>
  list.querySelectorAll<HTMLElement>(":scope > [data-sort-key]");

/** The composer while Newest puts it above the list, or `null`. */
const topComposer = (list: HTMLElement) =>
  list.parentElement?.querySelector<HTMLElement>(
    ":scope > [data-sort-composer]",
  ) ?? null;

/**
 * Where each mounted conversation sits on screen. On screen, not in the list:
 * Newest moves the composer above the list, and the cards in view should
 * glide down to make room rather than jump. The composer is drawn above the
 * list, so they slide out from under it.
 */
const sortRowOffsets = (list: HTMLElement) =>
  new Map(
    [...sortRows(list)].map(row => [
      row.dataset.sortKey ?? "",
      row.getBoundingClientRect().top,
    ]),
  );

/** Stops the moves still running, so the cards sit at their real places. */
const cancelRowMoves = (list: HTMLElement) => {
  for (const row of sortRows(list)) {
    for (const running of row.getAnimations()) {
      if (running.id === SORT_ANIMATION_ID) running.cancel();
    }
  }
};

/**
 * Moves each mounted conversation from where it was (`from`, screen tops by
 * key) to where it is now: ease-in-out, transform only. Cards new on screen
 * fade in when `fadeNew`. Running moves are cancelled first, so a change
 * mid-way starts from where the cards are.
 */
const playRowMoves = (
  list: HTMLElement,
  from: ReadonlyMap<string, number>,
  reduce: boolean,
  fadeNew: boolean,
) => {
  const limit = window.innerHeight;
  cancelRowMoves(list);
  const now = sortRowOffsets(list);
  for (const row of sortRows(list)) {
    const key = row.dataset.sortKey ?? "";
    const top = from.get(key);
    if (top === undefined) {
      if (fadeNew) row.animate([{ opacity: 0 }, { opacity: 1 }], SORT_ENTER);
      continue;
    }
    if (reduce) continue;
    // A card from far away starts just off screen, so the motion stays short.
    const offset = Math.max(
      -limit,
      Math.min(limit, top - (now.get(key) ?? top)),
    );
    if (Math.abs(offset) < 1) continue;
    row.animate(
      [{ transform: `translateY(${offset}px)` }, { transform: "none" }],
      SORT_MOVE,
    );
  }
};

interface SortSnapshot {
  /** A still copy of the composer on top, to play its exit. */
  composer: HTMLElement | null;
  reduce: boolean;
  tops: Map<string, number>;
}

/**
 * Leaves a still, inert copy of the composer where it was and fades it out:
 * its card first, then the solid backdrop over the time the cards take to
 * slide up, so they come into view instead of showing through it.
 */
const playComposerExit = (copy: HTMLElement, reduce: boolean) => {
  const card = copy.firstElementChild;
  card?.animate(
    reduce
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { opacity: 1, transform: "none" },
          { opacity: 0, transform: "translateY(-8px)" },
        ],
    COMPOSER_EXIT,
  );
  const backdrop = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
    ...SORT_MOVE,
    fill: "forwards",
    id: undefined,
  });
  void backdrop.finished.finally(() => {
    copy.remove();
  });
};

/**
 * Animates a change of sort (FLIP), transform and opacity only, ease-in-out
 * for things already on screen: `capture` the mounted conversations and the
 * composer right before the sort changes, and the commit with the new `sort`
 * moves each card from there; the composer fades in or out where Newest puts
 * it. A second change mid-way starts from where the cards are. Reduced motion
 * keeps only short fades.
 */
const useSortAnimation = (
  listRef: React.RefObject<HTMLElement | null>,
  sort: CommentSort,
) => {
  const before = React.useRef<null | SortSnapshot>(null);

  React.useLayoutEffect(() => {
    const snapshot = before.current;
    before.current = null;
    const list = listRef.current;
    if (!snapshot || !list) return;
    const { reduce, tops } = snapshot;

    const composer = topComposer(list);
    if (snapshot.composer && !composer) {
      list.parentElement?.append(snapshot.composer);
      playComposerExit(snapshot.composer, reduce);
    } else if (composer && !snapshot.composer) {
      composer.firstElementChild?.animate(
        reduce
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: "translateY(-8px)" },
              { opacity: 1, transform: "none" },
            ],
        COMPOSER_ENTER,
      );
    }

    playRowMoves(list, tops, reduce, true);
  }, [listRef, sort]);

  return () => {
    const list = listRef.current;
    if (!list) return;
    const composer = topComposer(list);
    let copy: HTMLElement | null = null;
    if (composer) {
      const root = list.parentElement;
      copy = composer.cloneNode(true) as HTMLElement;
      copy.removeAttribute("data-sort-composer");
      copy.removeAttribute("id");
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      Object.assign(copy.style, {
        insetInline: "0",
        pointerEvents: "none",
        position: "absolute",
        top: `${composer.getBoundingClientRect().top - (root?.getBoundingClientRect().top ?? 0)}px`,
      });
    }
    before.current = {
      composer: copy,
      reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      tops: sortRowOffsets(list),
    };
  };
};

const NO_POINTS: PointTotals = new Map();

const SORT_ICONS = {
  newest: lineIcon(SortDescendingIcon),
  oldest: lineIcon(SortAscendingIcon),
  top: lineIcon(TrendUpIcon),
} as const;

/**
 * The conversations as a window-scrolled virtual list: only the cards near the
 * screen are mounted, so a thread with hundreds of conversations stays fast.
 * The conversation a `#comment-...` link points to stays mounted wherever it
 * is, so the link can find, scroll to and focus it, and so do those with an
 * edit or reply form open.
 */
const CommentList = ({
  composer,
  display,
  targetId,
}: {
  /** Shown between the toolbar and the list, where Newest puts new comments. */
  composer?: React.ReactNode;
  display: AnyCommentsDisplay;
  /** The comment anchor in the URL hash, such as `comment-42`. */
  targetId: null | string;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const { tree } = comments;
  const queryClient = useQueryClient();
  const sort = useSavedCommentSort();
  const points = usePointTotals(tree);
  // Read once per section, so a live update never reshuffles the ranking.
  // Reactions the loader warmed rank a saved `top` from the first render.
  const pointsOptions = queryOptions({
    queryKey: ["core", "comments", "sort-points", React.useId()],
    queryFn: points.load,
    initialData: points.cached,
    staleTime: Infinity,
  });
  const pointsQuery = useQuery({
    ...pointsOptions,
    enabled: sort === "top",
  });
  // A saved `top` with nothing warmed shows a skeleton until it is ranked,
  // never a stand-in order that reshuffles once the points arrive.
  const isUnranked = sort === "top" && !pointsQuery.data;
  const waitingForPoints = isUnranked && !pointsQuery.isFetched;
  const hasPointsFailed = isUnranked && pointsQuery.isFetched;
  const visible = useStableOrder(
    tree,
    sort,
    sort === "top" ? (pointsQuery.data ?? NO_POINTS) : NO_POINTS,
  );
  const [isPicking, setIsPicking] = React.useState(false);
  const isRanking = isPicking || waitingForPoints;

  const newIdSet = new Set<ContentId>(comments.newCommentIds);
  const firstNewId = visible.find(node => newIdSet.has(node.id))?.id;
  // Only oldest first keeps everything new below the line.
  const unreadIdSet = new Set<ContentId>(
    sort === "oldest" ? comments.unreadCommentIds : [],
  );
  const firstUnreadId =
    unreadIdSet.size === 0
      ? undefined
      : visible.find(node => containsAny(node, unreadIdSet))?.id;
  // The timeline only reads in time order: never under Most points.
  const timeline =
    sort === "top"
      ? null
      : placeContentActivity(
          comments.activity,
          visible.map(node => nodeTime(node)),
          sort,
        );
  const activityRow = (
    entries: ContentActivityEntry[] | undefined,
  ): ConversationRow[] =>
    entries && entries.length > 0 ? [{ entries, kind: "activity" }] : [];
  const rows: ConversationRow[] = [
    ...visible.flatMap((node, index) => [
      ...activityRow(timeline?.before[index]),
      ...(node.id === firstUnreadId && node.id !== firstNewId
        ? [{ kind: "unread" } as const]
        : []),
      ...(node.id === firstNewId ? [{ kind: "separator" } as const] : []),
      { kind: "conversation", node } as const,
    ]),
    // What happened after the last comment waits until it is loaded.
    ...(comments.hasMore ? [] : activityRow(timeline?.tail)),
  ];
  // The linked comment, and those with a form open: unmounting one would lose
  // what was typed.
  const draftIdSet = new Set<ContentId>(comments.draftIds);
  const keepMounted = rows.flatMap((row, index) =>
    row.kind === "conversation" &&
    ((targetId !== null && containsAnchor(row.node, targetId, display)) ||
      (draftIdSet.size > 0 && containsAny(row.node, draftIdSet)))
      ? [index]
      : [],
  );

  const list = useWindowVirtualList<HTMLOListElement>({
    count: rows.length,
    estimateSize: index => {
      const row = rows.at(index);
      if (row?.kind === "activity") {
        return row.entries.length * ACTIVITY_ENTRY_ESTIMATE_PX;
      }

      return row?.kind === "conversation"
        ? CONVERSATION_ESTIMATE_PX
        : SEPARATOR_ESTIMATE_PX;
    },
    gap: ROW_GAP_PX,
    getItemKey: index => {
      const row = rows.at(index);

      if (!row) return index;

      if (row.kind === "activity") return `activity-${row.entries[0].id}`;

      return row.kind === "conversation"
        ? String(row.node.id)
        : row.kind === "unread"
          ? "unread"
          : "new";
    },
    keepMounted,
  });
  const captureSort = useSortAnimation(list.listProps.ref, sort);

  const pick = async (next: CommentSort) => {
    if (next === sort || isRanking) return;
    if (next !== "top") {
      captureSort();
      saveCommentSort(next);

      return;
    }
    setIsPicking(true);
    try {
      // Fresh points each time Most points is picked.
      await queryClient.query({ ...pointsOptions, staleTime: 0 });
      captureSort();
      saveCommentSort("top");
    } catch {
      toast.error(t("sort.failed"), { description: t("load_failed.desc") });
    } finally {
      setIsPicking(false);
    }
  };

  return (
    <div className="relative flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 empty:hidden">
        {tree.length > 1 ? (
          // On phones the picked sort keeps its label and the others are
          // icons, so a long label never pushes one out of the row.
          <Tabs
            className="min-w-0"
            onValueChange={next => {
              void pick(next as CommentSort);
            }}
            value={sort}
          >
            <TabsList aria-label={t("sort.label")}>
              {CONTENT_COMMENT_SORTS.map(item => {
                const Icon = SORT_ICONS[item];

                return (
                  <TabsTrigger key={item} value={item}>
                    <Icon aria-hidden="true" />
                    <span className={cn(item !== sort && "max-sm:sr-only")}>
                      {t(`sort.${item}`)}
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>
        ) : null}
        <ContentCommentsSelectToolbar />
      </div>
      {hasPointsFailed ? (
        <div className="flex flex-wrap items-center gap-3" role="alert">
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {t("sort.failed")}
          </p>
          <Button
            isLoading={pointsQuery.isFetching}
            onClick={() => {
              void pointsQuery.refetch();
            }}
            size="sm"
            variant="ghost"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("live.retry")}
          </Button>
        </div>
      ) : null}
      {composer}
      {waitingForPoints ? (
        <CommentsSkeleton label={t("loading")} />
      ) : (
        <ol
          aria-busy={isRanking}
          className={cn(
            "flex flex-col gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            isRanking && "opacity-60",
          )}
          {...list.listProps}
        >
          {list.items.map(item => {
            const row = rows.at(item.index);
            if (!row) return null;

            if (row.kind === "activity") {
              return (
                <ContentCommentsActivity
                  entries={row.entries}
                  key={item.key}
                  render={display.activity}
                  {...list.rowProps(item)}
                />
              );
            }
            if (row.kind === "unread") {
              return (
                <ContentCommentsUnreadSeparator
                  key={item.key}
                  {...list.rowProps(item)}
                />
              );
            }

            return row.kind === "separator" ? (
              <ContentCommentsNewSeparator
                key={item.key}
                {...list.rowProps(item)}
              />
            ) : (
              <ConversationRowCard
                data-sort-key={item.key}
                key={item.key}
                node={row.node}
                {...list.rowProps(item)}
              />
            );
          })}
        </ol>
      )}
    </div>
  );
};

/** The first load failed: say so and retry in place. */
const CommentsLoadError = () => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ChatTeardropTextIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle render={<h3 />}>{t("load_failed.title")}</EmptyTitle>
        <EmptyDescription>{t("load_failed.desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          isLoading={comments.isRefreshing}
          onClick={() => {
            void comments.retry();
          }}
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden="true" />
          {t("load_failed.retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

const CommentsEmpty = () => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  // No invitation to write where this visitor can't, or may not be able to.
  const isClosed = comments.closedToViewer || comments.closedPending;

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon" illustration="replies">
          <ChatIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle render={<h3 />}>
          {t(isClosed ? "empty.closed_title" : "empty.title")}
        </EmptyTitle>
        {isClosed ? null : (
          <EmptyDescription>{t("empty.desc")}</EmptyDescription>
        )}
      </EmptyHeader>
    </Empty>
  );
};

/** The section's body by load state: a skeleton, the error, empty, or the list. */
const CommentsBody = (props: React.ComponentProps<typeof CommentList>) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  if (comments.status === "pending") {
    return <CommentsSkeleton label={t("loading")} />;
  }
  if (comments.status === "error") return <CommentsLoadError />;
  if (comments.tree.length === 0) {
    return comments.activity.length > 0 ? (
      <div className="flex flex-col gap-4">
        <ol>
          <ContentCommentsActivity
            entries={comments.activity}
            render={props.display.activity}
          />
        </ol>
        <CommentsEmpty />
      </div>
    ) : (
      <CommentsEmpty />
    );
  }

  return (
    <div aria-busy={comments.isRefreshing}>
      <ContentCommentsSelection>
        <CommentList {...props} />
      </ContentCommentsSelection>
    </div>
  );
};

/**
 * Newest first puts the composer above the list, where new comments land.
 * Moving it remounts it and loses the text, so it waits until its form closes.
 */
const useComposerPlacement = (hideClosedNotice: boolean) => {
  const { comments } = useContentCommentsContext();
  const hasList = comments.status === "success" && comments.tree.length > 0;
  // A composer that turns up after the page did stays below the list, where it
  // moves no comment: with the notice hidden, nothing holds its place.
  const [isLate, setIsLate] = React.useState(false);
  if (!isLate && hideClosedNotice && comments.closedPending) setIsLate(true);
  const belongsOnTop = useSavedCommentSort() === "newest" && hasList && !isLate;
  const [isComposing, setIsComposing] = React.useState(false);
  const [isPlacedOnTop, setIsPlacedOnTop] = React.useState(belongsOnTop);
  if (!isComposing && isPlacedOnTop !== belongsOnTop) {
    setIsPlacedOnTop(belongsOnTop);
  }

  return { composerOnTop: isPlacedOnTop && hasList, setIsComposing };
};

/** Keyed by content, so a new array with the same ids keeps the set. */
const useOutlinedIds = (
  ids: AnyCommentsDisplay["outlinedIds"],
): ReadonlySet<string> => {
  const key = (ids ?? []).map(String).join(",");

  return React.useMemo<ReadonlySet<string>>(
    () => new Set(key ? key.split(",") : []),
    [key],
  );
};

const CommentsHeading = ({
  children,
  hidden,
  id,
}: {
  children: React.ReactNode;
  /** Only read out, for a page that shows the count elsewhere. */
  hidden?: boolean;
  id: string;
}) => (
  <h2
    className={cn(
      "text-foreground flex items-center gap-2 text-2xl font-semibold tracking-tight text-balance",
      // Still names the section and its place in the outline.
      hidden && "sr-only",
    )}
    id={id}
  >
    <ChatIcon
      aria-hidden="true"
      className="text-muted-foreground size-5"
      weight="duotone"
    />
    {children}
  </h2>
);

const ContentCommentsSection = ({
  className,
  display,
  hideClosedNotice,
  hideTitle,
  id,
  title,
}: {
  className?: string;
  display: AnyCommentsDisplay;
  hideClosedNotice?: boolean;
  hideTitle?: boolean;
  id: null | string;
  title?: React.ReactNode;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const headingId = React.useId();
  const animateEntries = useAnimateEntries();
  const { composerOnTop, setIsComposing } = useComposerPlacement(
    Boolean(hideClosedNotice),
  );
  const composer = (
    // Above the list, the cards a new sort moves slide out from under it.
    <div
      className={cn(
        "empty:hidden",
        composerOnTop && "bg-background relative z-10",
      )}
      data-sort-composer={composerOnTop ? "" : undefined}
    >
      <ContentCommentsComposer
        hideClosedNotice={hideClosedNotice}
        hideLabel
        onOpenChange={setIsComposing}
        showTitle={false}
      />
    </div>
  );
  const [postedReplyId, setPostedReplyId] = React.useState<ContentId | null>(
    null,
  );
  const authorIds = React.useMemo(
    () => new Set(display.authorIds ?? []),
    [display.authorIds],
  );
  const outlinedIds = useOutlinedIds(display.outlinedIds);
  const anchor = useRevealHashTarget({
    hasMore: comments.hasMore,
    isLoadingMore: comments.isLoadingMore,
    loadMore: comments.loadMore,
    prefix: CONTENT_COMMENT_ANCHOR_PREFIX,
    ready: comments.status === "success",
    renderedCount: comments.items.length,
  });
  const highlightedId = anchor.status === "found" ? anchor.targetId : null;
  const thread = React.useMemo<CardThreadContextValue>(
    () => ({
      animateEntries,
      authorIds,
      display,
      highlightedId,
      outlinedIds,
      postedReplyId,
      setPostedReplyId,
      signedIn: comments.userId !== null,
    }),
    [
      animateEntries,
      authorIds,
      comments.userId,
      display,
      highlightedId,
      outlinedIds,
      postedReplyId,
    ],
  );

  return (
    <section
      aria-labelledby={headingId}
      className={cn("flex flex-col gap-6", className)}
      id={id ?? undefined}
    >
      <CardThreadContext value={thread}>
        <CommentsHeading hidden={hideTitle} id={headingId}>
          {title ?? t("title", { count: comments.replyCount })}
        </CommentsHeading>

        <CommentsBody
          composer={composerOnTop ? composer : null}
          display={display}
          targetId={anchor.targetId}
        />

        {anchor.status === "missing" ? (
          <p
            className="text-muted-foreground text-sm leading-relaxed"
            role="status"
          >
            {t("anchor_missing")}
          </p>
        ) : null}
        {comments.truncated ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("truncated")}
          </p>
        ) : null}
        <ContentCommentsLiveStatus />
        <ContentCommentsLoadMore />
        {composerOnTop ? null : composer}
      </CardThreadContext>
    </section>
  );
};

/**
 * A complete comment section for one Content Engine record, the same in every
 * plugin: each top-level comment is a card with its replies below it in the
 * order written, each naming whom it answers, and a reply field at the bottom.
 * Comments carry reactions, **Quote**, **Share**, the actions menu and, with
 * `history`, an "edited" link to the edit history. The reader sorts by
 * Oldest, Newest or Most points (reaction points), saved in the
 * `vitnode_comments_sort` cookie for every section; the conversations are a
 * window-scrolled virtual list, so only those near the screen are mounted.
 * Below: live status, load more and the composer - the composer sits above
 * the list instead while Newest is saved. Scrolls to and rings the comment a
 * `#comment-...` link points to, loading more pages until it appears.
 *
 * For your own layout, use `ContentCommentsRoot` with `ContentCommentItem`,
 * `ContentCommentActions` and `ContentCommentComposer` instead.
 *
 * @example
 * ```tsx
 * <ContentComments
 *   anchorKey={comment => comment.slug}
 *   authorIds={[article.author.id]}
 *   comments={comments}
 *   permalink={anchorId => `/blog/${article.slug}#${anchorId}`}
 *   shareTitle={article.title}
 * />
 * ```
 */
export const ContentComments = <TRecord, TId extends ContentId>({
  className,
  comments,
  hideClosedNotice,
  hideTitle,
  id = "comments",
  title,
  ...display
}: ContentCommentsDisplay<TRecord> & {
  className?: string;
  /** From `useContentComments`. */
  comments: ContentCommentsController<TRecord, TId>;
  /**
   * Shows nothing instead of the "Comments are closed" note to visitors the
   * record is closed to. For pages that already mark it as closed.
   */
  hideClosedNotice?: boolean;
  /**
   * Hides the "N comments" heading on screen; screen readers still get it as
   * the section's name. For pages that already show the count elsewhere.
   */
  hideTitle?: boolean;
  /**
   * The section's element id, what `#comments` links scroll to. Pass `null`
   * when a wrapper of yours carries the id instead, such as one with a scroll
   * margin that also exists while the comments load.
   * @default "comments"
   */
  id?: null | string;
  /** Replaces the "N comments" heading. */
  title?: React.ReactNode;
}) => {
  const t = useTranslations("core.global");

  return (
    <ContentCommentsRoot
      comments={comments}
      fallback={<CommentsSkeleton label={t("loading")} />}
    >
      <ContentCommentsSection
        className={className}
        display={display as AnyCommentsDisplay}
        hideClosedNotice={hideClosedNotice}
        hideTitle={hideTitle}
        id={id}
        title={title}
      />
    </ContentCommentsRoot>
  );
};

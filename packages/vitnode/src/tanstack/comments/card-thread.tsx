import type { ContentId } from "@vitnode/api/content/ids";
import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import {
  ArrowBendUpLeftIcon,
  ArrowsInLineVerticalIcon,
  CaretUpDownIcon,
  EyeSlashIcon,
  QuotesIcon,
  ShareNetworkIcon,
} from "@phosphor-icons/react/ssr";
import { zodRichTextDocument } from "@vitnode/api/content/rich-text";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  AuthorAttribution,
  useAuthorAttributionName,
} from "@/components/author-attribution";
import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import { UserBlockLevelLabel } from "@/components/ignored-content";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { SharePopover } from "@/components/share-popover";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { TooltipGroup, TooltipGroupTrigger } from "@/components/ui/tooltip";
import { UserFormat } from "@/components/user-format";
import { UserPreview } from "@/components/user-preview";
import { ReactionBar } from "@/tanstack/reactions/reaction-bar";
import { ReactionPoints } from "@/tanstack/reactions/reaction-points";
import { useUserBlockLevel } from "@/views/blocks/use-user-block-level";

import type { ContentCommentsActivityRender } from "./activity";
import type { ContentCommentNode, ContentCommentTreeNode } from "./thread";

import {
  contentCommentAttribution,
  contentCommentAuthor,
  contentCommentAuthorName,
} from "./author";
import { ContentCommentEditHistory } from "./edit-history";
import {
  ContentCommentActions,
  ContentCommentComposer,
  openContentCommentComposer,
  preloadContentCommentComposer,
  useContentCommentItem,
} from "./item";
import { CommentReveal, CommentRevealPanel } from "./reveal";
import { useContentCommentsContext } from "./root";
import {
  ContentCommentSelectCheckbox,
  useIsCommentSelected,
} from "./selection";
import { CONTENT_COMMENT_ANCHOR_PREFIX } from "./thread";

/** How the default comments section links, labels and renders comments. */
export interface ContentCommentsDisplay<TRecord> {
  /**
   * Draws the plugin's own entries of the timeline between the comments,
   * from the hook's `activity` - such as a forum's "pinned this". Return
   * `null` to leave an entry to the Content Engine's default look.
   */
  activity?: ContentCommentsActivityRender;
  /**
   * What follows `comment-` in a comment's element id, for links such as
   * `#comment-42`. Defaults to the comment's id; return its slug to match
   * permalinks built from slugs.
   */
  anchorKey?: (record: TRecord) => string;
  /**
   * Users marked with an **Author** badge on their comments - the people who
   * wrote the commented record, such as an article's authors or a topic's
   * starter.
   */
  authorIds?: readonly number[];
  /** Use an inset card for each conversation. Omit for the plain bordered thread. */
  cardVariant?: React.ComponentProps<typeof Card>["variant"];
  /**
   * Comments outlined in green where they are, such as a topic's accepted
   * answer. The outline fades in and out as the list changes.
   */
  outlinedIds?: readonly ContentId[];
  /**
   * The link on a comment's date, and what **Share** shares. Gets the element
   * id, e.g. `comment-42`. Defaults to `#comment-42` on the current page.
   */
  permalink?: (anchorId: string) => string;
  /**
   * Points (`ReactionPoints`) at the top right of each comment, before its
   * menu: the sum of its reactions' points from AdminCP → Reactions. Off by
   * default.
   */
  points?: boolean;
  /**
   * Replaces parts of a comment, or adds to them. Each gets the comment's
   * public record; `actions`, `leading` and `meta` also get its
   * {@link ContentCommentRenderState}, so a plugin can leave a hidden comment
   * alone. They render only for a comment with a record, never for the
   * placeholder of a removed one.
   *
   * @example
   * ```tsx
   * // A plugin's own badge and button, without core knowing about them.
   * render={{
   *   meta: record =>
   *     record.id === answerId ? <Badge variant="success">Solution</Badge> : null,
   *   leading: (record, { hidden }) =>
   *     hidden ? null : <MarkAnswerButton commentId={record.id} />,
   * }}
   * ```
   */
  render?: {
    /**
     * Extra buttons in the row under the comment, next to **Reply** and
     * before the share and edit-history buttons.
     */
    actions?: (
      record: TRecord,
      state: ContentCommentRenderState,
    ) => React.ReactNode;
    /** The author's name; defaults to the `author` field's person. */
    author?: (record: TRecord) => React.ReactNode;
    /** First of the badges after the author's name, such as their role. */
    authorMeta?: (record: TRecord) => React.ReactNode;
    /** The text; defaults to the rich-text `field`. */
    body?: (record: TRecord) => React.ReactNode;
    /**
     * One button at the start of the row under the comment, before its
     * reactions - for the comment's main action, such as **Mark as answer**.
     */
    leading?: (
      record: TRecord,
      state: ContentCommentRenderState,
    ) => React.ReactNode;
    /** Last of the badges after the author's name. */
    meta?: (
      record: TRecord,
      state: ContentCommentRenderState,
    ) => React.ReactNode;
  };
  /** The title **Share** sends along, usually the commented record's. */
  shareTitle?: string;
}

/**
 * What a `render.actions`, `render.leading` or `render.meta` slot knows
 * about the comment beyond its record.
 */
export interface ContentCommentRenderState {
  /**
   * Hidden by a moderator: only readers who may see hidden comments get it,
   * dimmed. Leave out actions meant for public comments.
   */
  hidden: boolean;
}

export type AnyCommentsDisplay = ContentCommentsDisplay<unknown>;

export type CommentTreeNode = ContentCommentTreeNode<unknown>;

export interface CardThreadContextValue {
  animateEntries: boolean;
  authorIds: ReadonlySet<number>;
  display: AnyCommentsDisplay;
  highlightedId: null | string;
  /** `outlinedIds` as strings, so numeric and string ids compare alike. */
  outlinedIds: ReadonlySet<string>;
  postedReplyId: ContentId | null;
  setPostedReplyId: (id: ContentId | null) => void;
  signedIn: boolean;
}

export const CardThreadContext =
  React.createContext<CardThreadContextValue | null>(null);

const useCardThread = () => {
  const thread = React.use(CardThreadContext);
  if (!thread) {
    throw new Error("Comment cards render inside CardThreadContext.");
  }

  return thread;
};

const ENTER_CLASS =
  "ease-fluid transition-[opacity,translate] duration-200 starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none";

const COLLAPSIBLE_PANEL_CLASS =
  "ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]";

export const recordField = (record: unknown, name: string): unknown =>
  typeof record === "object" && record !== null && name in record
    ? (record as Record<string, unknown>)[name]
    : undefined;

export const readDate = (record: unknown, name: string): null | string => {
  const value = recordField(record, name);

  return typeof value === "string" ? value : null;
};

/** When a comment was published, or created before that. */
export const commentDate = (record: unknown): null | string =>
  readDate(record, "publishedAt") ?? readDate(record, "createdAt");

export const nodeTime = (node: ContentCommentNode<unknown>): number => {
  const date = node.record ? commentDate(node.record) : null;

  return date ? new Date(date).getTime() : 0;
};

/** The element id of a comment, e.g. `comment-42`. */
export const commentAnchorIdOf = (
  node: ContentCommentNode<unknown>,
  display: AnyCommentsDisplay,
): null | string =>
  node.record
    ? `${CONTENT_COMMENT_ANCHOR_PREFIX}${display.anchorKey ? display.anchorKey(node.record) : String(node.id)}`
    : null;

export const permalinkOf = (display: AnyCommentsDisplay, anchorId: string) =>
  display.permalink ? display.permalink(anchorId) : `#${anchorId}`;

/** Every reply below `node`, at any depth, each with the comment it answers. */
const flattenReplies = (
  node: CommentTreeNode,
): { node: CommentTreeNode; parent: CommentTreeNode }[] =>
  node.children.flatMap(child => [
    { node: child, parent: node },
    ...flattenReplies(child),
  ]);

const useEntry = (node: CommentTreeNode) => {
  const thread = useCardThread();
  const { comments } = useContentCommentsContext();
  const t = useTranslations("core.comments");
  const item = useContentCommentItem(node);
  const record = node.record;
  const anchorId = commentAnchorIdOf(node, thread.display);
  const author = record ? contentCommentAuthor(record) : null;
  const attribution = contentCommentAttribution(record);
  const attributionName = useAuthorAttributionName();
  const body = record
    ? zodRichTextDocument.safeParse(recordField(record, comments.field))
    : null;

  return {
    anchorId,
    attribution,
    author,
    authorId: anchorId ? `${anchorId}-author` : undefined,
    authorName:
      contentCommentAuthorName(author) ??
      attributionName(attribution) ??
      t("deleted_user"),
    body: body?.success ? body.data : null,
    isRecordAuthor: !!author && thread.authorIds.has(author.id),
    isHighlighted: anchorId !== null && anchorId === thread.highlightedId,
    isOutlined: record !== null && thread.outlinedIds.has(String(node.id)),
    isSelected: useIsCommentSelected(node),
    item,
    node,
    record,
    thread,
  };
};

type Entry = ReturnType<typeof useEntry>;

const usePostedReplyRef = (entry: Entry) => {
  const { node, thread } = entry;
  const posted = node.record !== null && node.id === thread.postedReplyId;

  return React.useCallback(
    (element: HTMLLIElement | null) => {
      if (!posted || !element) return;
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      element.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "center",
      });
      element.focus({ preventScroll: true });
      thread.setPostedReplyId(null);
    },
    [posted, thread],
  );
};

const anchorProps = (entry: Entry, className?: string) => ({
  className: cn("scroll-mt-24 outline-none", className),
  id: entry.anchorId ?? undefined,
  tabIndex: entry.anchorId ? -1 : undefined,
});

export const CommentAvatar = ({
  author,
  large = false,
}: Pick<Entry, "author"> & {
  /** As tall as the name and the date under it, for a card's header. */
  large?: boolean;
}) =>
  author ? (
    <UserPreview
      className="shrink-0 rounded-full"
      decorative
      nameCode={author.nameCode}
    >
      <Avatar
        alt=""
        className={large ? "size-10" : "size-8"}
        size={large ? 40 : 32}
        user={author}
      />
    </UserPreview>
  ) : (
    <span
      aria-hidden="true"
      className={cn(
        "bg-muted shrink-0 rounded-full",
        large ? "size-10" : "size-8",
      )}
    />
  );

/**
 * The comment's checkbox in select mode, in the top-right corner. A hidden
 * comment shows it on its notice, which stays visible while the comment is
 * collapsed. Sits in a box the size of an icon button, so it lines up with
 * the actions menu next to it.
 */
const SelectCheckbox = ({
  entry,
  onNotice = false,
}: {
  entry: Entry;
  onNotice?: boolean;
}) =>
  entry.node.hidden === onNotice ? (
    <span className="flex size-8 shrink-0 items-center justify-center empty:hidden">
      <ContentCommentSelectCheckbox name={entry.authorName} node={entry.node} />
    </span>
  ) : null;

interface Quote {
  body: RichTextDocument;
  key: number;
}

const selectedLines = (container: Element | null) => {
  const selection = window.getSelection();
  if (
    !container ||
    !selection ||
    selection.isCollapsed ||
    !selection.anchorNode ||
    !selection.focusNode ||
    !container.contains(selection.anchorNode) ||
    !container.contains(selection.focusNode)
  ) {
    return [];
  }

  return selection
    .toString()
    .split("\n")
    .map(line => line.trim())
    .filter(line => line !== "");
};

// Preserve the writer's visible name and an origin-relative permalink across topics.
const sourceOfQuote = (entry: Entry) => {
  if (!entry.anchorId) return null;
  try {
    const link = new URL(
      permalinkOf(entry.thread.display, entry.anchorId),
      window.location.href,
    );
    if (link.origin !== window.location.origin) return null;

    return link.pathname + link.hash;
  } catch {
    return null;
  }
};

const quoteDocument = (entry: Entry): RichTextDocument => {
  const lines = selectedLines(
    document.querySelector(`[data-comment-body="${entry.anchorId}"]`),
  );
  const quoted =
    lines.length > 0
      ? lines.map(line => ({
          content: [{ text: line, type: "text" }],
          type: "paragraph",
        }))
      : (entry.body?.content ?? []);

  return {
    content: [
      {
        attrs: {
          author: entry.authorName.slice(0, 120),
          avatar: entry.author?.avatarUrl ?? null,
          quotedAt: commentDate(entry.record),
          source: sourceOfQuote(entry),
        },
        content: quoted.map(node =>
          node.type === "blockquote"
            ? { type: "paragraph", content: [{ type: "text", text: "…" }] }
            : node,
        ),
        type: "blockquote",
      },
      { type: "paragraph" },
    ],
    type: "doc",
  };
};

const useQuoteReply = (entry: Entry) => {
  const [quote, setQuote] = React.useState<null | Quote>(null);

  return {
    clearQuote: () => {
      setQuote(null);
    },
    quote,
    startQuote: () => {
      const body = quoteDocument(entry);
      void openContentCommentComposer(() => {
        setQuote({ body, key: Date.now() });
        entry.item.setIsReplying(true);
      });
    },
  };
};

const QuoteButton = ({
  entry,
  onQuote,
}: {
  entry: Entry;
  onQuote: () => void;
}) => {
  const t = useTranslations("core.comments");
  if (!entry.item.canReply || entry.node.hidden || !entry.body) return null;

  return (
    <TooltipGroupTrigger
      content={t("quote_reply")}
      render={
        <Button
          aria-describedby={entry.authorId}
          aria-label={t("quote_reply")}
          className="text-muted-foreground"
          disabled={entry.item.isReplying}
          onClick={onQuote}
          onFocus={preloadContentCommentComposer}
          onMouseDown={event => event.preventDefault()}
          onPointerEnter={preloadContentCommentComposer}
          size="icon-sm"
          variant="ghost"
        />
      }
    >
      <QuotesIcon aria-hidden="true" weight="duotone" />
    </TooltipGroupTrigger>
  );
};

const CommentAuthor = ({ entry }: { entry: Entry }) => {
  const { attribution, author, record, thread } = entry;
  const renderAuthor = thread.display.render?.author;
  if (record && renderAuthor) return <>{renderAuthor(record)}</>;

  return author ? (
    <UserFormat
      className="text-foreground min-w-0 truncate font-semibold"
      format
      link
      user={author}
    />
  ) : (
    <AuthorAttribution
      attribution={attribution}
      className={attribution?.type === "guest" ? "font-semibold" : undefined}
    />
  );
};

const CommentHeader = ({ entry }: { entry: Entry }) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const { record } = entry;
  if (!record) return null;
  const date = commentDate(record);
  const { render } = entry.thread.display;

  return (
    // One column on phones, with the badges and the date at full width under the
    // buttons. From `sm` the badges follow the name, over the date.
    <div className="grid min-h-8 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-sm sm:grid-cols-[minmax(0,auto)_minmax(min-content,1fr)_auto] sm:gap-y-0.5">
      {/* A flex row, so the name's own ellipsis shows instead of a clip. */}
      <span className="flex min-w-0" id={entry.authorId}>
        <CommentAuthor entry={entry} />
      </span>
      {/* Who they are here; gone when there is nothing to say. */}
      <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 empty:hidden sm:col-span-1 sm:col-start-2 sm:row-start-1">
        {render?.authorMeta?.(record)}
        {entry.isRecordAuthor ? (
          <Badge
            className="text-muted-foreground font-medium"
            variant="outline"
          >
            {t("author_badge")}
          </Badge>
        ) : null}
        {render?.meta?.(record, { hidden: entry.node.hidden })}
      </div>
      <div className="col-span-2 row-start-3 flex min-w-0 flex-wrap items-center gap-x-2 sm:row-start-2">
        {date && entry.anchorId ? (
          <a
            className="text-muted-foreground hover:text-foreground rounded-sm tabular-nums underline-offset-4 hover:underline"
            href={permalinkOf(entry.thread.display, entry.anchorId)}
          >
            <time dateTime={new Date(date).toISOString()}>
              <DateFormat date={date} />
            </time>
            <span className="sr-only"> {t("permalink")}</span>
          </a>
        ) : null}
        {entry.node.editCount ? (
          entry.thread.signedIn && comments.history ? (
            <ContentCommentEditHistory
              commentId={entry.node.id}
              editCount={entry.node.editCount}
            />
          ) : (
            <span className="text-muted-foreground text-xs font-medium">
              {t("edits.trigger")}
            </span>
          )
        ) : null}
        {entry.node.hidden ? (
          <span className="text-muted-foreground inline-flex items-center gap-1 text-xs font-medium">
            ·{" "}
            <EyeSlashIcon
              aria-hidden="true"
              className="size-3.5"
              weight="duotone"
            />
            {t("visibility.hidden_label")}
          </span>
        ) : null}
      </div>
      <div className="col-start-2 row-start-1 -me-2 flex shrink-0 items-center gap-1 sm:col-start-3 sm:row-span-2">
        {/* How the comment landed, beside who wrote it - kept out of the
          footer, where it would read as one more reaction button. */}
        {entry.thread.display.points &&
        entry.item.reactionTarget &&
        !entry.node.hidden ? (
          <ReactionPoints className="h-8" target={entry.item.reactionTarget} />
        ) : null}
        <ContentCommentActions item={entry.item} node={entry.node} />
        <SelectCheckbox entry={entry} />
      </div>
    </div>
  );
};

const CommentBody = ({ entry }: { entry: Entry }) => {
  const t = useTranslations("core.comments");
  const { record } = entry;
  if (!record) return null;
  const custom = entry.thread.display.render?.body;

  return (
    <>
      <div data-comment-body={entry.anchorId ?? undefined}>
        {custom ? (
          custom(record)
        ) : entry.body ? (
          <RichTextContent
            className={cn(
              "text-base leading-relaxed text-pretty",
              entry.node.hidden ? "text-muted-foreground" : "text-foreground",
            )}
            content={entry.body}
          />
        ) : null}
      </div>
      {entry.node.hidden && entry.node.hiddenReason ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("visibility.hidden_reason", { reason: entry.node.hiddenReason })}
        </p>
      ) : null}
    </>
  );
};

const ShareButton = ({ entry }: { entry: Entry }) => {
  const t = useTranslations("core.comments");
  if (entry.node.hidden || !entry.record || !entry.anchorId) return null;

  return (
    <SharePopover
      description={t("share.description", { name: entry.authorName })}
      title={entry.thread.display.shareTitle ?? ""}
      url={permalinkOf(entry.thread.display, entry.anchorId)}
    >
      <TooltipGroupTrigger
        content={t("share.label")}
        render={
          <Button
            aria-describedby={entry.authorId}
            aria-label={t("share.label")}
            className="text-muted-foreground"
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <ShareNetworkIcon aria-hidden="true" weight="duotone" />
      </TooltipGroupTrigger>
    </SharePopover>
  );
};

const Reactions = ({ entry }: { entry: Entry }) => {
  const target = entry.item.reactionTarget;
  if (!target || entry.node.hidden) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReactionBar target={target} />
    </div>
  );
};

/** `render.leading` and the reactions, wrapping together on narrow cards. */
const LeadingAndReactions = ({ entry }: { entry: Entry }) => {
  const leading = entry.thread.display.render?.leading;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {entry.record && leading
        ? leading(entry.record, { hidden: entry.node.hidden })
        : null}
      <Reactions entry={entry} />
    </div>
  );
};

const ExtraActions = ({ entry }: { entry: Entry }) => {
  const actions = entry.thread.display.render?.actions;
  if (!entry.record || !actions) return null;

  return <>{actions(entry.record, { hidden: entry.node.hidden })}</>;
};

const ReplyForm = ({
  entry,
  onClose,
  quote,
}: {
  entry: Entry;
  onClose: () => void;
  quote: null | Quote;
}) => {
  const t = useTranslations("core.comments");
  const close = () => {
    entry.item.setIsReplying(false);
    onClose();
  };

  return (
    <ContentCommentComposer
      autoFocus
      hideLabel
      initialBody={quote?.body}
      key={quote?.key ?? "reply"}
      label={t("form.answer_label", { name: entry.authorName })}
      mode="create"
      onCancel={close}
      onDone={(_outcome, id) => {
        close();
        if (id !== null) entry.thread.setPostedReplyId(id);
      }}
      parentId={entry.node.id}
      unavailable={entry.item.isRemoved ? t("live.reply_removed") : undefined}
    />
  );
};

/** The reply form under a comment, opening and closing like an accordion. */
const ReplyComposer = (props: {
  entry: Entry;
  onClose: () => void;
  quote: null | Quote;
}) => (
  <CommentReveal className="-mt-1.5">
    {props.entry.record && props.entry.item.isReplying ? (
      <CommentRevealPanel className="pt-1.5" key="reply">
        <ReplyForm {...props} />
      </CommentRevealPanel>
    ) : null}
  </CommentReveal>
);

const EditComposer = ({ entry }: { entry: Entry }) => {
  const t = useTranslations("core.comments");
  if (!entry.record || !entry.item.editing) return null;

  return (
    <ContentCommentComposer
      autoFocus
      editable={entry.item.editing}
      hideLabel
      id={entry.node.id}
      label={t("form.edit_label")}
      mode="edit"
      onCancel={entry.item.stopEditing}
      onDone={entry.item.stopEditing}
      unavailable={entry.item.isRemoved ? t("live.edit_removed") : undefined}
    />
  );
};

const Notice = ({
  children,
  expanded = false,
  onToggle,
  trailing,
}: {
  children: React.ReactNode;
  expanded?: boolean;
  onToggle?: () => void;
  /** Shown after the toggle, such as the select-mode checkbox. */
  trailing?: React.ReactNode;
}) => {
  const t = useTranslations("core.comments");

  return (
    <div
      className={cn(
        "bg-muted/40 flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2 transition-[border-color] duration-200",
        expanded ? "border-border" : "border-transparent",
      )}
    >
      <p className="text-muted-foreground text-sm leading-relaxed italic">
        {children}
      </p>
      <div className="flex shrink-0 items-center gap-1 has-data-[slot=checkbox]:-me-2">
        {onToggle ? (
          <Button
            aria-expanded={expanded}
            className="text-muted-foreground shrink-0"
            onClick={onToggle}
            size="sm"
            variant="ghost"
          >
            <ActionSwapIcon value={expanded ? "hide" : "show"}>
              {expanded ? (
                <ArrowsInLineVerticalIcon aria-hidden />
              ) : (
                <CaretUpDownIcon aria-hidden />
              )}
            </ActionSwapIcon>
            <ActionSwapText value={expanded ? "hide" : "show"}>
              {expanded ? t("hidden.hide") : t("hidden.show")}
            </ActionSwapText>
          </Button>
        ) : null}
        {trailing}
      </div>
    </div>
  );
};

const HiddenGate = ({
  children,
  entry,
  onShownChange,
}: {
  children: React.ReactNode;
  entry: Entry;
  /** Told each time the reader shows or hides the comment. */
  onShownChange?: (shown: boolean) => void;
}) => {
  const t = useTranslations("core.comments");
  const blockLevel = useUserBlockLevel(entry.author?.id);
  const [shown, setShown] = React.useState(false);
  const [wasHighlighted, setWasHighlighted] = React.useState(false);
  if (entry.isHighlighted !== wasHighlighted) {
    setWasHighlighted(entry.isHighlighted);
    if (entry.isHighlighted) setShown(true);
  }
  const open = shown || !!entry.item.editing;

  if (!entry.node.hidden && !blockLevel) return <>{children}</>;
  const toggle = (next: boolean) => {
    setShown(next);
    onShownChange?.(next);
  };

  return (
    <Collapsible onOpenChange={toggle} open={open}>
      <Notice
        expanded={open}
        onToggle={() => {
          toggle(!open);
        }}
        trailing={<SelectCheckbox entry={entry} onNotice />}
      >
        {blockLevel && !entry.node.hidden ? (
          <UserBlockLevelLabel className="not-italic" level={blockLevel} />
        ) : (
          t("hidden.notice")
        )}
      </Notice>
      <CollapsibleContent className={COLLAPSIBLE_PANEL_CLASS}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
};

const ReplyRow = ({
  isFirst,
  isLast,
  node,
  replyingTo,
}: {
  isFirst: boolean;
  isLast: boolean;
  node: CommentTreeNode;
  replyingTo: CommentTreeNode | null;
}) => {
  const t = useTranslations("core.comments");
  const entry = useEntry(node);
  const { clearQuote, quote, startQuote } = useQuoteReply(entry);
  const postedReplyRef = usePostedReplyRef(entry);
  const replyingToAuthor = replyingTo?.record
    ? contentCommentAuthor(replyingTo.record)
    : null;

  return (
    <li
      {...anchorProps(entry, cn(entry.thread.animateEntries && ENTER_CLASS))}
      ref={postedReplyRef}
    >
      {entry.record ? (
        <HiddenGate entry={entry}>
          <div
            className={cn(
              "px-4 transition-[color,background-color,box-shadow,outline-color] duration-200 ease-out motion-reduce:transition-none",
              // An input's focus look in green: the line on the edge, the
              // soft ring just inside it, since the card clips anything outside.
              entry.isOutlined &&
                "bg-success/5 ring-success outline-success/25 dark:outline-success/40 ring-1 outline-3 -outline-offset-4 ring-inset",
              (entry.isHighlighted || entry.isSelected) && "bg-primary/5",
              entry.isHighlighted && "ring-primary/50 ring-2 ring-inset",
            )}
            data-state={entry.isSelected ? "selected" : undefined}
          >
            <div className="flex gap-3">
              <div className="flex w-8 shrink-0 flex-col items-center">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-3 w-0.5",
                    isFirst ? "bg-transparent" : "bg-border",
                  )}
                />
                <CommentAvatar author={entry.author} />
                <span
                  aria-hidden="true"
                  className={cn(
                    "w-0.5 flex-1",
                    isLast ? "bg-transparent" : "bg-border",
                  )}
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-3 pb-3">
                {entry.item.editing ? (
                  <EditComposer entry={entry} />
                ) : (
                  <>
                    <div className="flex flex-col">
                      <CommentHeader entry={entry} />
                      {replyingTo?.record ? (
                        <p className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1 text-xs">
                          {t.rich("in_reply_to", {
                            name: () =>
                              replyingToAuthor ? (
                                <UserFormat
                                  className="min-w-0 truncate font-medium"
                                  format
                                  link
                                  user={replyingToAuthor}
                                />
                              ) : (
                                <AuthorAttribution
                                  attribution={contentCommentAttribution(
                                    replyingTo.record,
                                  )}
                                />
                              ),
                          })}
                        </p>
                      ) : null}
                    </div>
                    <CommentBody entry={entry} />
                    <div className="-ms-2 flex min-h-8 items-center justify-between gap-2">
                      <LeadingAndReactions entry={entry} />
                      <div className="ms-auto -me-2 flex items-center">
                        <ExtraActions entry={entry} />
                        <TooltipGroup>
                          <QuoteButton entry={entry} onQuote={startQuote} />
                          {entry.item.canReply ? (
                            <TooltipGroupTrigger
                              content={t("reply")}
                              render={
                                <Button
                                  aria-describedby={entry.authorId}
                                  aria-expanded={entry.item.isReplying}
                                  aria-label={t("reply")}
                                  className="text-muted-foreground"
                                  onClick={() => {
                                    if (entry.item.isReplying) {
                                      entry.item.setIsReplying(false);
                                      clearQuote();
                                    } else {
                                      void openContentCommentComposer(() => {
                                        entry.item.setIsReplying(true);
                                      });
                                    }
                                  }}
                                  onFocus={preloadContentCommentComposer}
                                  onPointerEnter={preloadContentCommentComposer}
                                  size="icon-sm"
                                  variant="ghost"
                                />
                              }
                            >
                              <ArrowBendUpLeftIcon aria-hidden="true" />
                            </TooltipGroupTrigger>
                          ) : null}
                          <ShareButton entry={entry} />
                        </TooltipGroup>
                      </div>
                    </div>
                    <ReplyComposer
                      entry={entry}
                      onClose={clearQuote}
                      quote={quote}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </HiddenGate>
      ) : null}
    </li>
  );
};

const ThreadReplyField = ({
  entry,
  onClose,
  quote,
}: {
  entry: Entry;
  onClose: () => void;
  quote: null | Quote;
}) => {
  const t = useTranslations("core.comments");
  // An open form outlives the permission, so what was typed isn't lost.
  if (!entry.record || (!entry.item.canReply && !entry.item.isReplying)) {
    return null;
  }

  return (
    <CommentReveal>
      {entry.item.isReplying ? (
        <CommentRevealPanel className="p-3" key="form">
          <ReplyForm entry={entry} onClose={onClose} quote={quote} />
        </CommentRevealPanel>
      ) : (
        <CommentRevealPanel className="p-3" key="field">
          <button
            className={cn(
              "border-input text-muted-foreground hover:border-ring focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-md border px-3 text-start text-sm transition-colors duration-150 ease-out outline-none focus-visible:ring-3",
              entry.thread.display.cardVariant
                ? "bg-card dark:bg-input/30 min-h-9 pointer-coarse:min-h-11"
                : "bg-background py-2.5",
            )}
            onClick={() => {
              void openContentCommentComposer(() => {
                entry.item.setIsReplying(true);
              });
            }}
            onFocus={preloadContentCommentComposer}
            onPointerEnter={preloadContentCommentComposer}
            type="button"
          >
            <ArrowBendUpLeftIcon
              aria-hidden="true"
              className="size-4 shrink-0"
            />
            {t("write_reply")}
          </button>
        </CommentRevealPanel>
      )}
    </CommentReveal>
  );
};

/**
 * The top-level comment of a card: avatar, author and date on a tinted header
 * (primary-tinted while selected), then its text, reactions, reply count,
 * **Quote** and **Share**.
 */
const ThreadHead = ({
  entry,
  onQuote,
  replyCount,
}: {
  entry: Entry;
  onQuote: () => void;
  replyCount: number;
}) => {
  const t = useTranslations("core.comments");
  const Body = entry.thread.display.cardVariant ? CardContent : "div";

  return (
    <div
      className={cn(
        "transition-colors duration-150 ease-out motion-reduce:transition-none",
        entry.isSelected && "bg-primary/5",
      )}
      data-state={entry.isSelected ? "selected" : undefined}
    >
      <div
        className={cn(
          "px-4 py-3 transition-colors duration-150 ease-out motion-reduce:transition-none",
          !entry.thread.display.cardVariant && [
            "border-b",
            !entry.isSelected && "bg-muted/40",
          ],
        )}
      >
        <div className="flex items-center gap-3">
          <CommentAvatar author={entry.author} large />
          <div className="min-w-0 flex-1">
            <CommentHeader entry={entry} />
          </div>
        </div>
      </div>
      <Body className="flex flex-col gap-2 px-4 py-3">
        <CommentBody entry={entry} />
        <div className="-ms-1 flex min-h-8 items-center justify-between gap-2">
          <LeadingAndReactions entry={entry} />
          <div className="ms-auto -me-2 flex items-center gap-2">
            {replyCount > 0 ? (
              <span className="text-muted-foreground inline-flex items-center gap-1 text-sm tabular-nums">
                {t.rich("reply_count", {
                  count: replyCount,
                  number: () => <SlidingNumber value={replyCount} />,
                })}
              </span>
            ) : null}
            <div className="flex items-center">
              <ExtraActions entry={entry} />
              <TooltipGroup>
                <QuoteButton entry={entry} onQuote={onQuote} />
                <ShareButton entry={entry} />
              </TooltipGroup>
            </div>
          </div>
        </div>
      </Body>
    </div>
  );
};

/**
 * One conversation as a card: the top-level comment with its avatar, author,
 * date and actions on a tinted header, its text, reactions, **Quote** and
 * **Share**, then every reply below it in the order written - each naming
 * whom it answers - and a reply field at the bottom.
 */
export const ContentCommentCard = ({
  className,
  node,
  style,
  ...props
}: Omit<React.ComponentProps<"li">, "children" | "id" | "tabIndex"> & {
  node: CommentTreeNode;
}) => {
  const thread = useCardThread();
  const anchorId = commentAnchorIdOf(node, thread.display);

  return (
    <li
      {...props}
      className={cn(
        "scroll-mt-24 outline-none",
        thread.animateEntries && ENTER_CLASS,
        className,
      )}
      id={anchorId ?? undefined}
      style={style}
      tabIndex={anchorId ? -1 : undefined}
    >
      <CardConversation node={node} />
    </li>
  );
};

/** The first comment of a conversation, its editor, or what is left of it. */
const CardHead = ({
  entry,
  node,
  onQuote,
  onShownChange,
  replyCount,
}: {
  entry: ReturnType<typeof useEntry>;
  node: CommentTreeNode;
  onQuote: React.ComponentProps<typeof ThreadHead>["onQuote"];
  onShownChange: (shown: boolean) => void;
  replyCount: number;
}) =>
  entry.record ? (
    <HiddenGate entry={entry} onShownChange={onShownChange}>
      {entry.item.editing ? (
        <div className="p-4">
          <EditComposer entry={entry} />
        </div>
      ) : (
        <ThreadHead entry={entry} onQuote={onQuote} replyCount={replyCount} />
      )}
    </HiddenGate>
  ) : (
    <RemovedHeader node={node} />
  );

const CardReplies = ({
  node,
  replies,
}: {
  node: CommentTreeNode;
  replies: ReturnType<typeof flattenReplies>;
}) =>
  replies.length > 0 ? (
    <ol>
      {replies.map((reply, index) => (
        <ReplyRow
          isFirst={index === 0}
          isLast={index === replies.length - 1}
          key={String(reply.node.id)}
          node={reply.node}
          replyingTo={reply.parent === node ? null : reply.parent}
        />
      ))}
    </ol>
  ) : null;

/**
 * The inside of `ContentCommentCard`, memoized: a virtual list moves the card
 * on every frame a row above it grows (a reply form opening), and only the
 * card's position should change then.
 */
const CardConversation = React.memo(({ node }: { node: CommentTreeNode }) => {
  const entry = useEntry(node);
  const { clearQuote, quote, startQuote } = useQuoteReply(entry);
  const replies = React.useMemo(
    () =>
      flattenReplies(node)
        .filter(reply => reply.node.record !== null)
        .toSorted((a, b) => nodeTime(a.node) - nodeTime(b.node)),
    [node],
  );
  // An ignored or blocked author's conversation offers no reply field until
  // the reader shows its first comment.
  const headBlocked = useUserBlockLevel(entry.author?.id) !== null;
  const [headShown, setHeadShown] = React.useState(false);
  const canReplyHere = !headBlocked || headShown || entry.isHighlighted;

  const variant = entry.thread.display.cardVariant;
  const outline = cn(
    entry.isOutlined &&
      "border-success ring-success/25 dark:ring-success/40 ring-3",
    entry.isHighlighted && "ring-primary/50 ring-2",
  );
  const conversation = (
    <>
      <CardHead
        entry={entry}
        node={node}
        onQuote={startQuote}
        onShownChange={setHeadShown}
        replyCount={replies.length}
      />
      {replies.length > 0 || (entry.record && canReplyHere) ? (
        <div
          className={
            variant ? undefined : "bg-muted/40 dark:bg-background border-t"
          }
        >
          <CardReplies node={node} replies={replies} />
          {canReplyHere ? (
            <div className={cn(replies.length > 0 && "border-t")}>
              <ThreadReplyField
                entry={entry}
                onClose={clearQuote}
                quote={quote}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return variant ? (
    <Card
      className={cn("overflow-hidden", entry.isOutlined && "border", outline)}
      variant={variant}
    >
      {conversation}
    </Card>
  ) : (
    <div
      className={cn(
        "text-card-foreground overflow-hidden rounded-lg border transition-[border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none",
        outline,
      )}
    >
      {conversation}
    </div>
  );
});

/**
 * The header of a conversation whose first comment was deleted or hidden from
 * this reader while it still had replies: no text, no author.
 */
const RemovedHeader = ({ node }: { node: CommentTreeNode }) => {
  const t = useTranslations("core.comments");
  const { deleted } = node;

  return (
    <Notice>
      {deleted
        ? deleted.byAuthor
          ? t("placeholder.by_author")
          : t("placeholder.by_moderator")
        : t("removed")}
    </Notice>
  );
};

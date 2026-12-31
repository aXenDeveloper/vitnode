import {
  DotsThreeOutlineIcon,
  EyeIcon,
  EyeSlashIcon,
  FlagIcon,
  PencilIcon,
  TrashIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { useAuthorAttributionName } from "@/components/author-attribution";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { preloadEditor } from "@/components/ui/editor";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { trackPromise } from "@/lib/track-promise";

import type * as ComposerModule from "./composer-form";
import type { ContentCommentComposerFormProps } from "./composer-form";
import type * as HideFormModule from "./hide-form";
import type { ContentCommentHideFormProps } from "./hide-form";
import type { ContentCommentNode } from "./thread";
import type { ContentCommentEditable } from "./use-content-comments";

import {
  contentCommentAttribution,
  contentCommentAuthor,
  contentCommentAuthorName,
} from "./author";
import { ContentCommentsClosedNote } from "./closed-note";
import { useContentCommentErrorToast, useContentCommentsContext } from "./root";

let composerModule: React.ReactPromise<typeof ComposerModule> | undefined;

/** The comment form's code and the editor's, loaded once. */
const loadComposer = () =>
  (composerModule ??= trackPromise(
    Promise.all([import("./composer-form"), preloadEditor()]).then(
      ([module]) => module,
    ),
  ));

const ComposerForm = (props: ContentCommentComposerFormProps) => {
  const { default: Form } = React.use(loadComposer());

  return <Form {...props} />;
};

/** Starts loading the comment form, e.g. when the pointer reaches **Reply**. */
export const preloadContentCommentComposer = () => {
  void loadComposer();
};

/**
 * Runs `open` once the comment form has loaded, so it opens at its real size
 * instead of growing from a skeleton. Opens anyway when loading fails, so the
 * form's error shows.
 */
export const openContentCommentComposer = async (open: () => void) => {
  try {
    await loadComposer();
  } catch {
    // Opening renders the form, which hands the loading error to its boundary.
  }
  open();
};

/**
 * The comment form - a new comment, a reply or an edit - loaded on first use
 * with a skeleton of its size. A reply under a closed record that a moderator
 * may still answer gets a "closed" line above it. Render it inside a comments
 * root.
 */
export const ContentCommentComposer = (
  props: ContentCommentComposerFormProps,
) => (
  <div className="flex min-w-0 flex-col gap-2">
    {props.mode === "create" && props.parentId !== null ? (
      <ContentCommentsClosedNote />
    ) : null}
    <React.Suspense
      fallback={
        <Skeleton aria-hidden="true" className="h-40 w-full rounded-lg" />
      }
    >
      <ComposerForm {...props} />
    </React.Suspense>
  </div>
);

let hideFormModule: React.ReactPromise<typeof HideFormModule> | undefined;

/**
 * Starts loading the hide reason form, e.g. when the pointer reaches its menu.
 * Once it settles, the form renders at once, without its skeleton.
 */
export const loadHideForm = () =>
  (hideFormModule ??= trackPromise(import("./hide-form")));

const HideForm = (props: ContentCommentHideFormProps) => {
  const { default: Form } = React.use(loadHideForm());

  return <Form {...props} />;
};

/**
 * The hide reason form, loaded on first use with a skeleton of its size. Put
 * it in a popover under a `PopoverTitle`; it also fits a record that is not a
 * comment, such as a forum topic. Needs `CONTENT_COMMENTS_NAMESPACES`.
 */
export const LazyHideForm = (props: ContentCommentHideFormProps) => (
  <React.Suspense
    fallback={
      <Skeleton aria-hidden="true" className="h-36 w-full rounded-lg" />
    }
  >
    <HideForm {...props} />
  </React.Suspense>
);

/**
 * The state one comment needs: what the visitor may do with it, whether an
 * action runs on it, and its edit and reply forms. Use it to build your own
 * comment; `ContentComments` uses it for every comment it renders.
 */
export const useContentCommentItem = (node: ContentCommentNode<unknown>) => {
  const { comments } = useContentCommentsContext();
  const showError = useContentCommentErrorToast();
  const [editing, setEditing] = React.useState<ContentCommentEditable | null>(
    null,
  );
  const [isReplying, setIsReplying] = React.useState(false);
  const permissions = comments.permissionsOf(node.id);
  const isBusy = comments.busy !== null && comments.busy.id === node.id;
  const hasDraft = editing !== null || isReplying;
  const { trackDraft } = comments;

  // A live update must not unmount a form the reader is typing in.
  React.useEffect(() => {
    if (!hasDraft) return;
    trackDraft(node.id, true);

    return () => {
      trackDraft(node.id, false);
    };
  }, [hasDraft, node.id, trackDraft]);

  return {
    /** Whether **Reply** shows: the visitor may write, under `maxDepth`, not hidden. */
    canReply: comments.canReply(node),
    /** The values the edit form opened with, or `null` when not editing. */
    editing,
    /** The reacted-to record of this comment, or `null` without `reactions`. */
    reactionTarget: comments.reactionTarget(node.id),
    /** `true` while any action runs on the thread; start no other. */
    isAnyBusy: comments.busy !== null,
    /** `true` while an action runs on this comment. */
    isBusy,
    isReplying,
    /**
     * The comment was removed, or is no longer visible to this reader, while
     * a form was open on it: it stays only so the typed text is not lost, and
     * can no longer be saved or answered.
     */
    isRemoved: node.removed && node.record !== null,
    /** The server's answers, limited to the actions the plugin wired up. */
    permissions: {
      canDelete: comments.features.delete && permissions.canDelete,
      canEdit: comments.features.edit && permissions.canEdit,
      canHide: comments.features.hide && permissions.canHide,
      canReact: comments.features.reactions && permissions.canReact,
      canReport: comments.features.report && permissions.canReport,
      canWarn:
        comments.features.warn &&
        permissions.canWarn &&
        contentCommentAuthor(node.record) !== null,
    },
    setIsReplying,
    /** Loads the editable values, then opens the edit form. */
    startEditing: async () => {
      if (comments.busy) return;
      comments.setEditing(node.id);
      try {
        const result = await comments.loadEditable(node.id);
        if (result.ok) setEditing(result.value);
        else showError(result.status);
      } finally {
        comments.setEditing(null);
      }
    },
    stopEditing: () => {
      setEditing(null);
    },
  };
};

/** What `useContentCommentItem` returns. */
export type ContentCommentItemState = ReturnType<typeof useContentCommentItem>;

interface MenuOrigin {
  height: number;
  width: number;
}

const HIDE_PROMPT_MORPH_CLASS =
  "[clip-path:inset(-2rem_round_var(--radius-lg))] transition-[opacity,scale,translate,clip-path] data-starting-style:translate-none data-starting-style:scale-100 data-starting-style:[clip-path:inset(0_calc(100%-var(--menu-width,100%))_calc(100%-var(--menu-height,100%))_0_round_var(--radius-lg))] data-[side=top]:data-starting-style:[clip-path:inset(calc(100%-var(--menu-height,100%))_calc(100%-var(--menu-width,100%))_0_0_round_var(--radius-lg))]";

/** The shared items of a comment's menu, under the plugin's own. */
const CommentMenuItems = ({
  hasOwnItems,
  item,
  node,
  onVisibility,
}: {
  /** The plugin put items of its own above these. */
  hasOwnItems: boolean;
  item: ContentCommentItemState;
  node: ContentCommentNode<unknown>;
  /** **Hide** or **Unhide** was chosen. */
  onVisibility: () => void;
}) => {
  const t = useTranslations("core.comments");
  const { requestDelete, requestReport, requestWarn } =
    useContentCommentsContext();
  const { canDelete, canEdit, canHide, canReport, canWarn } = item.permissions;

  return (
    <>
      {canEdit ? (
        <DropdownMenuItem
          onClick={() => {
            void item.startEditing();
          }}
        >
          <PencilIcon aria-hidden="true" weight="duotone" />
          {t("edit")}
        </DropdownMenuItem>
      ) : null}
      {canReport ? (
        <DropdownMenuItem
          onClick={() => {
            requestReport(node);
          }}
        >
          <FlagIcon aria-hidden="true" weight="duotone" />
          {t("report")}
        </DropdownMenuItem>
      ) : null}
      {canWarn ? (
        <DropdownMenuItem
          onClick={() => {
            requestWarn(node);
          }}
        >
          <WarningIcon aria-hidden="true" weight="duotone" />
          {t("warn")}
        </DropdownMenuItem>
      ) : null}
      {(canHide || canDelete) &&
      (canEdit || canReport || canWarn || hasOwnItems) ? (
        <DropdownMenuSeparator />
      ) : null}
      {canHide ? (
        <DropdownMenuItem onClick={onVisibility}>
          {node.hidden ? (
            <EyeIcon aria-hidden="true" weight="duotone" />
          ) : (
            <EyeSlashIcon aria-hidden="true" weight="duotone" />
          )}
          {node.hidden
            ? t("visibility.unhide.action")
            : t("visibility.hide.action")}
        </DropdownMenuItem>
      ) : null}
      {canDelete ? (
        <DropdownMenuItem
          onClick={() => {
            requestDelete(node);
          }}
          variant="destructive"
        >
          <TrashIcon aria-hidden="true" weight="duotone" />
          {t("delete.action")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
};

/** Asks for an optional reason before hiding, growing out of the closed menu. */
const HidePrompt = ({
  anchor,
  onHide,
  onOpenChange,
  open,
  origin,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  /** Hides the comment; resolves to `false` when that failed. */
  onHide: (reason: null | string) => Promise<boolean>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  origin: MenuOrigin | null;
}) => {
  const t = useTranslations("core.comments");

  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <PopoverContent
        align="start"
        anchor={anchor}
        className={cn(
          "w-80 max-w-[calc(100vw-2rem)] gap-3 p-3",
          HIDE_PROMPT_MORPH_CLASS,
        )}
        style={
          origin
            ? ({
                "--menu-height": `${origin.height}px`,
                "--menu-width": `${origin.width}px`,
              } as React.CSSProperties)
            : undefined
        }
      >
        <PopoverTitle className="px-1">
          {t("visibility.hide.prompt_title")}
        </PopoverTitle>
        <LazyHideForm
          description={t("visibility.hide.prompt_desc")}
          onCancel={() => {
            onOpenChange(false);
          }}
          onHide={async reason => {
            if (await onHide(reason)) {
              onOpenChange(false);
            }
          }}
        />
      </PopoverContent>
    </Popover>
  );
};

/**
 * The **More actions** menu of one comment: Edit, Report, Warn author, Hide or Unhide and
 * Delete, each shown only when the plugin wired it up and the server allows
 * it. Hiding asks for an optional reason in a popover; deleting asks for
 * confirmation. Renders nothing when no action is available.
 *
 * `children` adds your own menu items above the shared ones.
 */
export const ContentCommentActions = ({
  children,
  className,
  item,
  node,
}: {
  children?: React.ReactNode;
  className?: string;
  /** The comment's state from `useContentCommentItem`. */
  item: ContentCommentItemState;
  node: ContentCommentNode<unknown>;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const showError = useContentCommentErrorToast();
  const menuRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const [isHidePromptOpen, setIsHidePromptOpen] = React.useState(false);
  const [hidePromptOrigin, setHidePromptOrigin] =
    React.useState<MenuOrigin | null>(null);
  const { canDelete, canEdit, canHide, canReport, canWarn } = item.permissions;
  const isHidden = node.hidden;
  const attributionName = useAuthorAttributionName();
  const name =
    contentCommentAuthorName(contentCommentAuthor(node.record)) ??
    attributionName(contentCommentAttribution(node.record)) ??
    t("deleted_user");

  const hasSharedItems = [canEdit, canReport, canWarn, canHide, canDelete].some(
    Boolean,
  );

  if (!node.record || !hasSharedItems) {
    return children ? (
      <DropdownMenuShell
        className={className}
        label={t("more_actions", { name })}
      >
        {children}
      </DropdownMenuShell>
    ) : null;
  }

  const preload = () => {
    if (canEdit) preloadContentCommentComposer();
    if (canHide && !isHidden) void loadHideForm();
  };

  const changeVisibility = async (reason: null | string = null) => {
    const result = isHidden
      ? await comments.unhide(node.id)
      : await comments.hide(node.id, reason);
    if (!result.ok) {
      showError(result.status);

      return false;
    }

    const action = isHidden ? "unhide" : "hide";
    toast.success(t(`visibility.${action}.title`), {
      description: t(`visibility.${action}.desc`),
    });

    return true;
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          onFocus={preload}
          onPointerEnter={preload}
          ref={triggerRef}
          render={
            <Button
              aria-label={t("more_actions", { name })}
              className={cn("text-muted-foreground font-semibold", className)}
              disabled={item.isAnyBusy && !item.isBusy}
              isLoading={item.isBusy}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-44" ref={menuRef}>
          {children}
          <CommentMenuItems
            hasOwnItems={Boolean(children)}
            item={item}
            node={node}
            onVisibility={() => {
              if (isHidden) {
                void changeVisibility();

                return;
              }
              const rect = menuRef.current?.getBoundingClientRect();
              setHidePromptOrigin(
                rect ? { height: rect.height, width: rect.width } : null,
              );
              setIsHidePromptOpen(true);
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {canHide && !isHidden ? (
        <HidePrompt
          anchor={triggerRef}
          onHide={changeVisibility}
          onOpenChange={setIsHidePromptOpen}
          open={isHidePromptOpen}
          origin={hidePromptOrigin}
        />
      ) : null}
    </>
  );
};

const DropdownMenuShell = ({
  children,
  className,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label: string;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          aria-label={label}
          className={cn("text-muted-foreground font-semibold", className)}
          size="icon-sm"
          variant="ghost"
        />
      }
    >
      <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
    </DropdownMenuTrigger>
    <DropdownMenuContent className="min-w-44">{children}</DropdownMenuContent>
  </DropdownMenu>
);

import type { ContentPermissions } from "@vitnode/core/tanstack/content";
import type { CSSProperties } from "react";

import {
  ArrowsMergeIcon,
  ArrowsSplitIcon,
  DotsThreeOutlineIcon,
  EyeIcon,
  EyeSlashIcon,
  FlagIcon,
  FolderOpenIcon,
  LockIcon,
  LockOpenIcon,
  PencilIcon,
  PushPinIcon,
  PushPinSlashIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useAuthorAttributionName } from "@vitnode/core/components/author-attribution";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
} from "@vitnode/core/components/ui/popover";
import {
  ContentCommentHideForm,
  preloadContentCommentHideForm,
} from "@vitnode/core/tanstack/comments";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportDialog } from "@vitnode/core/tanstack/moderation";
import { cn } from "cn";
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslations } from "use-intl";

import type { ForumAttribution, ForumPerson } from "./forum-data";

import { FORUM_HREF, forumHref, topicEditHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import { topicTarget } from "./topic-data";
import { useTopicActions } from "./use-topic-actions";

const RestructureDialog = lazy(
  async () => await import("./restructure-dialog"),
);

const TopicMoveDialog = lazy(async () => ({
  default: (await import("./topic-move-dialog")).TopicMoveDialog,
}));

interface MenuProps {
  author: ForumPerson;
  authorAttribution: ForumAttribution;
  closed: boolean;
  /** The forum the topic is in, preselected when moving it. */
  forumId: number;
  /** The forum's slug, where deleting the topic leaves to. */
  forumSlug?: string;
  /** Hidden from readers: the menu offers Unhide instead of Hide. */
  hidden: boolean;
  title: string;
  topicId: number;
}

/**
 * The hide prompt grows out of the menu it replaces: it starts clipped to the
 * menu's size at the trigger's corner (top-right, or bottom-right when it
 * opens upwards) and opens to its own. The menu is end-aligned, so the clip
 * keeps the right edge.
 */
const HIDE_PROMPT_MORPH_CLASS =
  "[clip-path:inset(-2rem_round_var(--radius-xl))] transition-[opacity,scale,translate,clip-path] data-starting-style:translate-none data-starting-style:scale-100 data-starting-style:[clip-path:inset(0_0_calc(100%-var(--menu-height,100%))_calc(100%-var(--menu-width,100%))_round_var(--radius-lg))] data-[side=top]:data-starting-style:[clip-path:inset(calc(100%-var(--menu-height,100%))_0_0_calc(100%-var(--menu-width,100%))_round_var(--radius-lg))]";

// Standalone menus have no page-level permission subscription to reuse.
const StandaloneMenu = (props: MenuProps) => {
  const permissions = useTopicPermissions([props.topicId]).of(props.topicId);
  return <Menu {...props} permissions={permissions} />;
};

/**
 * The topic's **Edit** button and its **More actions** menu: Pin or Unpin,
 * Close or Reopen, Move, Report, Hide or Unhide and Delete, each shown only
 * when the server allows it. Hiding asks for an optional reason in a popover,
 * deleting asks for confirmation and then leaves for the topic's forum. Asked
 * in the browser, so a cached page stays shared. Renders nothing when no
 * action is available.
 */
export const TopicActionsMenu = ({
  permissions,
  ...props
}: MenuProps & { permissions?: ContentPermissions }) =>
  permissions ? (
    <Menu {...props} permissions={permissions} />
  ) : (
    <StandaloneMenu {...props} />
  );

const Menu = ({
  author,
  authorAttribution,
  closed,
  forumId,
  forumSlug,
  hidden,
  permissions: { canClose, canDelete, canEdit, canHide, canMove, canReport },
  title,
  topicId,
}: MenuProps & { permissions: ContentPermissions }) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const attributionName = useAuthorAttributionName();
  const {
    canPin,
    closeMutation,
    deleteMutation,
    hideMutation,
    pinMutation,
    pinned,
  } = useTopicActions(topicId, {
    afterDelete: forumSlug ? forumHref(forumSlug) : FORUM_HREF,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuSize, setMenuSize] = useState<null | {
    height: number;
    width: number;
  }>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [change, setChange] = useState<"merge" | "split" | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [hideOpen, setHideOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const canManage = canPin || canClose || canMove;
  const hasMenu = canManage || canReport || canHide || canDelete;
  if (!canEdit && !hasMenu) return null;

  return (
    <>
      {canEdit ? (
        <HrefLink
          className={buttonVariants({ size: "sm", variant: "ghost" })}
          href={topicEditHref(topicId)}
        >
          <PencilIcon aria-hidden="true" weight="duotone" />
          {t("edit")}
        </HrefLink>
      ) : null}
      {hasMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            onFocus={
              canHide && !hidden ? preloadContentCommentHideForm : undefined
            }
            onPointerEnter={
              canHide && !hidden ? preloadContentCommentHideForm : undefined
            }
            ref={triggerRef}
            render={
              <Button
                aria-label={t("more_actions")}
                isLoading={
                  pinMutation.isPending ||
                  closeMutation.isPending ||
                  hideMutation.isPending
                }
                size="icon"
                variant="ghost"
              />
            }
          >
            <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44" ref={menuRef}>
            {canPin ? (
              <DropdownMenuItem
                onClick={() => {
                  pinMutation.mutate(!pinned);
                }}
              >
                {pinned ? (
                  <PushPinSlashIcon aria-hidden="true" weight="duotone" />
                ) : (
                  <PushPinIcon aria-hidden="true" weight="duotone" />
                )}
                {pinned ? t("pin.unpin") : t("pin.pin")}
              </DropdownMenuItem>
            ) : null}
            {canClose ? (
              <DropdownMenuItem
                onClick={() => {
                  closeMutation.mutate(!closed);
                }}
              >
                {closed ? (
                  <LockOpenIcon aria-hidden="true" weight="duotone" />
                ) : (
                  <LockIcon aria-hidden="true" weight="duotone" />
                )}
                {closed ? t("reopen") : t("close")}
              </DropdownMenuItem>
            ) : null}
            {canMove ? (
              <DropdownMenuItem
                onClick={() => {
                  setMoveOpen(true);
                }}
              >
                <FolderOpenIcon aria-hidden="true" weight="duotone" />
                {t("move")}
              </DropdownMenuItem>
            ) : null}
            {canMove && !hidden ? (
              <>
                {canClose && !closed ? (
                  <DropdownMenuItem
                    onClick={() => {
                      setChange("merge");
                    }}
                  >
                    <ArrowsMergeIcon aria-hidden weight="duotone" />
                    {t("merge")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() => {
                    setChange("split");
                  }}
                >
                  <ArrowsSplitIcon aria-hidden weight="duotone" />
                  {t("split")}
                </DropdownMenuItem>
              </>
            ) : null}
            {canReport ? (
              <>
                {canManage ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  onClick={() => {
                    setReportOpen(true);
                  }}
                >
                  <FlagIcon aria-hidden="true" weight="duotone" />
                  {t("report")}
                </DropdownMenuItem>
              </>
            ) : null}
            {(canHide || canDelete) && (canManage || canReport) ? (
              <DropdownMenuSeparator />
            ) : null}
            {canHide ? (
              <DropdownMenuItem
                onClick={() => {
                  if (hidden) {
                    hideMutation.mutate(false);

                    return;
                  }
                  const rect = menuRef.current?.getBoundingClientRect();
                  setMenuSize(
                    rect ? { height: rect.height, width: rect.width } : null,
                  );
                  // Opens once the form is there (preloaded on hover or focus),
                  // so it grows from the menu at its real size, not from a
                  // skeleton. A failed load opens it too, to show the error.
                  const open = () => {
                    setHideOpen(true);
                  };
                  void preloadContentCommentHideForm().then(open, open);
                }}
              >
                {hidden ? (
                  <EyeIcon aria-hidden="true" weight="duotone" />
                ) : (
                  <EyeSlashIcon aria-hidden="true" weight="duotone" />
                )}
                {hidden ? t("unhide") : t("hide")}
              </DropdownMenuItem>
            ) : null}
            {canDelete ? (
              <DropdownMenuItem
                onClick={() => {
                  setDeleteOpen(true);
                }}
                variant="destructive"
              >
                <TrashIcon aria-hidden="true" weight="duotone" />
                {t("delete.action")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {change && canMove && !hidden ? (
        <Suspense fallback={null}>
          <RestructureDialog
            topicId={topicId}
            action={change}
            close={() => {
              setChange(null);
            }}
          />
        </Suspense>
      ) : null}
      {canMove ? (
        <Suspense fallback={null}>
          <TopicMoveDialog
            currentForumId={forumId}
            onOpenChange={setMoveOpen}
            open={moveOpen}
            title={title}
            topicId={topicId}
          />
        </Suspense>
      ) : null}
      {canReport ? (
        <ReportDialog
          onOpenChange={setReportOpen}
          open={reportOpen}
          preview={{
            meta: author?.name ?? attributionName(authorAttribution),
            title,
          }}
          target={topicTarget(topicId)}
          typeLabel={t("report_type")}
        />
      ) : null}
      {canHide && !hidden ? (
        <Popover onOpenChange={setHideOpen} open={hideOpen}>
          <PopoverContent
            align="end"
            anchor={triggerRef}
            className={cn(
              "w-80 max-w-[calc(100vw-2rem)] gap-3 p-3",
              HIDE_PROMPT_MORPH_CLASS,
            )}
            style={
              menuSize
                ? ({
                    "--menu-height": `${menuSize.height}px`,
                    "--menu-width": `${menuSize.width}px`,
                  } as CSSProperties)
                : undefined
            }
          >
            <PopoverTitle className="px-1">
              {t("hide_prompt.title")}
            </PopoverTitle>
            <ContentCommentHideForm
              description={t("hide_prompt.desc")}
              onCancel={() => {
                setHideOpen(false);
              }}
              onHide={async reason => {
                // A failure keeps the popover open; its toast says why.
                await hideMutation.mutateAsync({ reason }).then(
                  () => {
                    setHideOpen(false);
                  },
                  () => undefined,
                );
              }}
            />
          </PopoverContent>
        </Popover>
      ) : null}
      {canDelete ? (
        <ConfirmActionAlertDialog
          description={t("delete.desc")}
          icon={<TrashIcon aria-hidden weight="duotone" />}
          onOpenChange={setDeleteOpen}
          onSubmit={async ({ onClose }) => {
            // A failure keeps the dialog open; its toast says why.
            await deleteMutation.mutateAsync().then(onClose, () => undefined);
          }}
          open={deleteOpen}
          textSubmit={t("delete.confirm")}
          title={t("delete.title", { title })}
        />
      ) : null}
    </>
  );
};

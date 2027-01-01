import type { ContentPermissions } from "@vitnode/core/tanstack/content";

import {
  DotsThreeOutlineIcon,
  PencilIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useAuthorAttributionName } from "@vitnode/core/components/author-attribution";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { preloadContentCommentHideForm } from "@vitnode/core/tanstack/comments";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportDialog } from "@vitnode/core/tanstack/moderation";
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslations } from "use-intl";

import type { ForumAttribution, ForumPerson } from "./forum-data";

import { FORUM_HREF, forumHref, topicEditHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import {
  prefixChoicesOf,
  topicPrefixQueryOptions,
  usePrefixOptions,
} from "./prefix-queries";
import { topicTarget } from "./topic-data";
import { TopicHidePrompt, useTopicHidePrompt } from "./topic-hide-prompt";
import { hasTopicMenuItems, TopicMenuItems } from "./topic-menu-items";
import { useTopicActions } from "./use-topic-actions";

const TopicMoveDialog = lazy(async () => ({
  default: (await import("./topic-move-dialog")).TopicMoveDialog,
}));

const TopicPrefixDialog = lazy(async () => ({
  default: (await import("./topic-prefix-dialog")).TopicPrefixDialog,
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

const Menu = (props: MenuProps & { permissions: ContentPermissions }) => {
  const t = useTranslations("@vitnode/forum.topics.detail");

  return (
    <>
      {props.permissions.canEdit ? (
        <HrefLink
          className={buttonVariants({ size: "sm", variant: "ghost" })}
          href={topicEditHref(props.topicId)}
        >
          <PencilIcon aria-hidden="true" weight="duotone" />
          {t("edit")}
        </HrefLink>
      ) : null}
      <MoreActions {...props} />
    </>
  );
};

const ReportTopicDialog = ({
  author,
  authorAttribution,
  onOpenChange,
  open,
  title,
  topicId,
}: Pick<MenuProps, "author" | "authorAttribution" | "title" | "topicId"> & {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const attributionName = useAuthorAttributionName();

  return (
    <ReportDialog
      onOpenChange={onOpenChange}
      open={open}
      preview={{
        meta: author?.name ?? attributionName(authorAttribution),
        title,
      }}
      target={topicTarget(topicId)}
      typeLabel={t("report_type")}
    />
  );
};

/** The **More actions** menu with the dialogs its actions open. */
const MoreActions = ({
  author,
  authorAttribution,
  closed,
  forumId,
  forumSlug,
  hidden,
  permissions,
  title,
  topicId,
}: MenuProps & { permissions: ContentPermissions }) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const {
    canPin,
    closeMutation,
    deleteMutation,
    hideMutation,
    pinMutation,
    pinned,
    prefixMutation,
  } = useTopicActions(topicId, {
    afterDelete: forumSlug ? forumHref(forumSlug) : FORUM_HREF,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const { openFromMenu, ...hidePrompt } = useTopicHidePrompt(menuRef);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [prefixOpen, setPrefixOpen] = useState(false);
  const { data: prefix = null } = useQuery(topicPrefixQueryOptions(topicId));
  // `canPin` is the moderator's grant to edit topics in this forum.
  const choices = prefixChoicesOf(
    usePrefixOptions({ enabled: canPin }),
    forumId,
  );
  const canSetPrefix = canPin && (choices.usable.length > 0 || prefix !== null);
  const can = { ...permissions, canPin, canSetPrefix };
  if (!hasTopicMenuItems(can)) return null;

  const asksToHide = can.canHide && !hidden;
  const preloadHideForm = asksToHide
    ? preloadContentCommentHideForm
    : undefined;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          onFocus={preloadHideForm}
          onPointerEnter={preloadHideForm}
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
          <TopicMenuItems
            can={can}
            is={{ closed, hidden, pinned }}
            on={{
              close: () => {
                closeMutation.mutate(!closed);
              },
              delete: () => {
                setDeleteOpen(true);
              },
              hide: () => {
                if (hidden) hideMutation.mutate(false);
                else openFromMenu();
              },
              move: () => {
                setMoveOpen(true);
              },
              pin: () => {
                pinMutation.mutate(!pinned);
              },
              prefix: () => {
                setPrefixOpen(true);
              },
              report: () => {
                setReportOpen(true);
              },
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {can.canMove ? (
        <Suspense fallback={null}>
          <TopicMoveDialog
            currentForumId={forumId}
            onOpenChange={setMoveOpen}
            open={moveOpen}
            prefixes={[prefix?.id ?? null]}
            title={title}
            topicId={topicId}
          />
        </Suspense>
      ) : null}
      {canSetPrefix ? (
        <Suspense fallback={null}>
          <TopicPrefixDialog
            choices={choices}
            current={prefix}
            onOpenChange={setPrefixOpen}
            onSave={async next => {
              // A failure keeps the dialog open; its toast says why.
              await prefixMutation.mutateAsync(next).then(
                () => setPrefixOpen(false),
                () => undefined,
              );
            }}
            open={prefixOpen}
            title={title}
          />
        </Suspense>
      ) : null}
      {can.canReport ? (
        <ReportTopicDialog
          author={author}
          authorAttribution={authorAttribution}
          onOpenChange={setReportOpen}
          open={reportOpen}
          title={title}
          topicId={topicId}
        />
      ) : null}
      {asksToHide ? (
        <TopicHidePrompt
          anchor={triggerRef}
          onHide={async reason => await hideMutation.mutateAsync({ reason })}
          {...hidePrompt}
        />
      ) : null}
      {can.canDelete ? (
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

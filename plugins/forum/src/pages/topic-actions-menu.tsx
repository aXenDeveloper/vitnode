import type { ContentPermissions } from "@vitnode/core/tanstack/content";

import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { DotsThreeIcon } from "@vitnode/core/icons/dots-three";
import { FlagIcon } from "@vitnode/core/icons/flag";
import { FolderOpenIcon } from "@vitnode/core/icons/folder-open";
import { LockIcon } from "@vitnode/core/icons/lock";
import { LockOpenIcon } from "@vitnode/core/icons/lock-open";
import { PencilIcon } from "@vitnode/core/icons/pencil";
import { PushPinIcon } from "@vitnode/core/icons/push-pin";
import { PushPinSlashIcon } from "@vitnode/core/icons/push-pin-slash";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportDialog } from "@vitnode/core/tanstack/moderation";
import { lazy, Suspense, useState } from "react";
import { useTranslations } from "use-intl";

import type { ForumPerson } from "./forum-data";

import { topicEditHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import { topicTarget } from "./topic-data";
import { useTopicActions } from "./use-topic-actions";

const TopicMoveDialog = lazy(async () => ({
  default: (await import("./topic-move-dialog")).TopicMoveDialog,
}));

interface MenuProps {
  author: ForumPerson;
  closed: boolean;
  /** The forum the topic is in, preselected when moving it. */
  forumId: number;
  title: string;
  topicId: number;
}

// Standalone menus have no page-level permission subscription to reuse.
const StandaloneMenu = (props: MenuProps) => {
  const permissions = useTopicPermissions([props.topicId]).of(props.topicId);
  return <Menu {...props} permissions={permissions} />;
};

/**
 * The topic's **More actions** menu beside Follow: Pin or Unpin, Close or
 * Reopen, Move, Edit and Report, each shown only when the server allows it.
 * Asked in the browser, so a cached page stays shared. Renders nothing when no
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
  closed,
  forumId,
  permissions: { canClose, canEdit, canMove, canReport },
  title,
  topicId,
}: MenuProps & { permissions: ContentPermissions }) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const { canPin, closeMutation, pinMutation, pinned } =
    useTopicActions(topicId);
  const [reportOpen, setReportOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  if (!canPin && !canClose && !canMove && !canEdit && !canReport) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("more_actions")}
              isLoading={pinMutation.isPending || closeMutation.isPending}
              size="icon"
              variant="ghost"
            />
          }
        >
          <DotsThreeIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {canPin ? (
            <DropdownMenuItem
              onClick={() => {
                pinMutation.mutate(!pinned);
              }}
            >
              {pinned ? (
                <PushPinSlashIcon aria-hidden="true" />
              ) : (
                <PushPinIcon aria-hidden="true" />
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
                <LockOpenIcon aria-hidden="true" />
              ) : (
                <LockIcon aria-hidden="true" />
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
              <FolderOpenIcon aria-hidden="true" />
              {t("move")}
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <DropdownMenuItem
              render={<HrefLink href={topicEditHref(topicId)} />}
            >
              <PencilIcon aria-hidden="true" />
              {t("edit")}
            </DropdownMenuItem>
          ) : null}
          {canReport ? (
            <>
              {canPin || canClose || canMove || canEdit ? (
                <DropdownMenuSeparator />
              ) : null}
              <DropdownMenuItem
                onClick={() => {
                  setReportOpen(true);
                }}
              >
                <FlagIcon aria-hidden="true" />
                {t("report")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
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
          preview={{ meta: author?.name ?? null, title }}
          target={topicTarget(topicId)}
          typeLabel={t("report_type")}
        />
      ) : null}
    </>
  );
};

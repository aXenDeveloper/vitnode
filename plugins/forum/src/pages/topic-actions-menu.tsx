import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportDialog } from "@vitnode/core/tanstack/moderation";
import {
  EllipsisIcon,
  FlagIcon,
  LockIcon,
  LockOpenIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";

import type { ForumPerson } from "./forum-data";

import { topicEditHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import { topicTarget } from "./topic-data";
import { useTopicActions } from "./use-topic-actions";

/**
 * The topic's **More actions** menu beside Follow: Pin or Unpin, Close or
 * Reopen, Edit and Report, each shown only when the server allows it. Asked in the browser, so
 * a cached page stays shared. Renders nothing when no action is available.
 */
export const TopicActionsMenu = ({
  author,
  closed,
  title,
  topicId,
}: {
  author: ForumPerson;
  closed: boolean;
  title: string;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const { canClose, canEdit, canReport } = useTopicPermissions([topicId]).of(
    topicId,
  );
  const { canPin, closeMutation, pinMutation, pinned } =
    useTopicActions(topicId);
  const [reportOpen, setReportOpen] = useState(false);
  if (!canPin && !canClose && !canEdit && !canReport) return null;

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
          <EllipsisIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {canPin ? (
            <DropdownMenuItem
              onClick={() => {
                pinMutation.mutate(!pinned);
              }}
            >
              {pinned ? (
                <PinOffIcon aria-hidden="true" />
              ) : (
                <PinIcon aria-hidden="true" />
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
              {canPin || canClose || canEdit ? <DropdownMenuSeparator /> : null}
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

import {
  ArchiveIcon,
  PauseIcon,
  PencilSimpleIcon,
  PlayIcon,
  RocketLaunchIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";

import type { ModcpAnnouncement } from "./announcements-api";

import {
  ANNOUNCEMENTS_MODCP_ROOT,
  changeAnnouncementStatusRequest,
} from "./announcements-api";
import { useAnnouncementErrorMessage } from "./announcement-errors";

/**
 * Edit, publish, pause or resume, and archive one announcement. Each button
 * is there only when the moderator holds the permission; a pause or resume
 * keeps its place and swaps its label.
 */
export const AnnouncementRowActions = ({
  announcement,
}: {
  announcement: ModcpAnnouncement;
}) => {
  const t = useTranslations("core.moderation.announcements");
  const queryClient = useQueryClient();
  const errorMessage = useAnnouncementErrorMessage();
  const [pending, setPending] = React.useState<null | string>(null);
  const { permissions, status } = announcement;

  const run = async (
    action: "archive" | "pause" | "publish" | "resume",
  ): Promise<boolean> => {
    setPending(action);
    const result = await changeAnnouncementStatusRequest(announcement.id, {
      action,
      version: announcement.version,
    });
    setPending(null);
    await queryClient.invalidateQueries({ queryKey: ANNOUNCEMENTS_MODCP_ROOT });
    if ("error" in result) {
      toast.error(t("actions.error"), {
        description: errorMessage(result.error.code),
      });

      return false;
    }
    toast.success(t(`actions.${action}_done`), {
      description: t("actions.done_desc"),
    });

    return true;
  };

  const pausable = status === "live" || status === "scheduled";
  const paused = status === "paused";
  const busy = pending !== null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {permissions.edit ? (
        <Button
          disabled={busy}
          nativeButton={false}
          render={
<Link to={`/modcp/announcements/${announcement.id}`} />
          }
          size="sm"
          variant="outline"
        >
          <PencilSimpleIcon aria-hidden="true" weight="duotone" />
          {t("actions.edit")}
        </Button>
      ) : null}
      {permissions.publish && status === "draft" ? (
        <Button
          disabled={busy && pending !== "publish"}
          isLoading={pending === "publish"}
          onClick={() => void run("publish")}
          size="sm"
        >
          <RocketLaunchIcon aria-hidden="true" weight="duotone" />
          {t("actions.publish")}
        </Button>
      ) : null}
      {permissions.publish && (pausable || paused) ? (
        <Button
          disabled={busy && pending !== "pause" && pending !== "resume"}
          isLoading={pending === "pause" || pending === "resume"}
          onClick={() => void run(paused ? "resume" : "pause")}
          size="sm"
          variant="outline"
        >
          <ActionSwapIcon value={paused ? "resume" : "pause"}>
            {paused ? (
              <PlayIcon aria-hidden="true" weight="duotone" />
            ) : (
              <PauseIcon aria-hidden="true" weight="duotone" />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={paused ? "resume" : "pause"}>
            {paused ? t("actions.resume") : t("actions.pause")}
          </ActionSwapText>
        </Button>
      ) : null}
      {permissions.archive ? (
        <ConfirmActionAlertDialog
          description={t("actions.archive_confirm_desc")}
          onSubmit={async ({ onClose }) => {
            if (await run("archive")) onClose();
          }}
          textSubmit={t("actions.archive")}
          title={t("actions.archive_confirm_title")}
        >
          <Button disabled={busy} size="sm" variant="ghost">
            <ArchiveIcon aria-hidden="true" weight="duotone" />
            {t("actions.archive")}
          </Button>
        </ConfirmActionAlertDialog>
      ) : null}
    </div>
  );
};

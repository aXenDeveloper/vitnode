import {
  ArrowClockwiseIcon,
  CalendarBlankIcon,
  PencilSimpleIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";
import type { ScheduledMessage } from "@/contract/messages";

import { cancelScheduled } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys, scheduledQueryOptions } from "@/client/queries";

import { bodyToText } from "./body";
import ScheduleDialog from "./schedule-dialog";
import { useScheduledTimeText } from "./schedule-time";

const ScheduledItem = ({
  item,
  onCancel,
  onEdit,
}: {
  item: ScheduledMessage;
  onCancel: () => Promise<void>;
  onEdit: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.composer.schedule");
  const timeText = useScheduledTimeText();
  const text = bodyToText(item.body).trim();

  return (
    <li className="flex items-start gap-2 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="line-clamp-2 text-sm wrap-anywhere">
          {text || t("files", { count: item.files.length })}
        </p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {timeText(item.sendAt)}
        </p>
        {item.status === "failed" && (
          <p className="text-destructive flex items-center gap-1 text-xs">
            <WarningCircleIcon
              aria-hidden
              className="size-3.5"
              weight="duotone"
            />
            {t("not_sent")}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-0.5 pointer-coarse:gap-3">
        {item.status === "pending" && (
          <TooltipWithContent text={t("edit")}>
            <Button
              aria-label={t("edit")}
              onClick={onEdit}
              size="icon-sm"
              variant="ghost"
            >
              <PencilSimpleIcon aria-hidden weight="duotone" />
            </Button>
          </TooltipWithContent>
        )}
        <ConfirmActionAlertDialog
          description={t("delete_desc")}
          onSubmit={async ({ onClose }) => {
            await onCancel();
            onClose();
          }}
          textSubmit={t("delete")}
          title={t("delete_title")}
        >
          <Button aria-label={t("delete")} size="icon-sm" variant="ghost">
            <TrashIcon aria-hidden weight="duotone" />
          </Button>
        </ConfirmActionAlertDialog>
      </div>
    </li>
  );
};

/** The viewer's own messages waiting for their time in one conversation. */
const ScheduledList = ({
  conversation,
  isOpen,
  onOpenChange,
  viewerId,
}: {
  conversation: Conversation;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.composer.schedule");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const query = useQuery(scheduledQueryOptions(viewerId, conversation.id));
  const [editing, setEditing] = React.useState<null | ScheduledMessage>(null);
  const [isEditing, setIsEditing] = React.useState(false);
  const [editCount, setEditCount] = React.useState(0);
  const items = (query.data?.scheduled ?? []).filter(
    item => item.status === "pending" || item.status === "failed",
  );

  const cancel = async (id: number) => {
    try {
      await cancelScheduled(id);
      toast.success(t("deleted"), { description: t("deleted_desc") });
    } catch (error) {
      toast.error(t("delete_failed"), { description: errorText(error) });
    }
    await queryClient.invalidateQueries({
      queryKey: chatsKeys.scheduled(viewerId, conversation.id),
    });
  };

  return (
    <>
      <Dialog onOpenChange={onOpenChange} open={isOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("list_title")}</DialogTitle>
            <DialogDescription>{t("list_desc")}</DialogDescription>
          </DialogHeader>
          {query.isPending ? (
            <div aria-busy className="flex flex-col gap-3" role="status">
              <span className="sr-only">{t("loading")}</span>
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : query.isError ? (
            <div
              className="flex flex-col items-center gap-3 py-6 text-sm"
              role="alert"
            >
              {t("load_error")}
              <Button
                isLoading={query.isFetching}
                onClick={() => void query.refetch()}
                size="sm"
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden />
                {t("retry")}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-6 text-center text-sm">
              <CalendarBlankIcon
                aria-hidden
                className="text-muted-foreground mb-1 size-6"
                weight="duotone"
              />
              <p className="font-medium">{t("empty")}</p>
              <p className="text-muted-foreground">{t("empty_desc")}</p>
            </div>
          ) : (
            <ul className="divide-y">
              {items.map(item => (
                <ScheduledItem
                  item={item}
                  key={item.id}
                  onCancel={async () => {
                    await cancel(item.id);
                  }}
                  onEdit={() => {
                    setEditing(item);
                    setEditCount(count => count + 1);
                    setIsEditing(true);
                  }}
                />
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      {editing && (
        <ScheduleDialog
          conversation={conversation}
          isOpen={isEditing}
          key={editCount}
          message={{ body: editing.body, fileIds: [], replyToId: null }}
          onOpenChange={setIsEditing}
          scheduled={editing}
          viewerId={viewerId}
        />
      )}
    </>
  );
};

export default ScheduledList;

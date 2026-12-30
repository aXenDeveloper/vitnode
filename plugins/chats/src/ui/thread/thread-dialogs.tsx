import { ReportDialog } from "@vitnode/core/tanstack/moderation";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";
import type { ConversationKind } from "@/contract/values";

import { manifest } from "@/manifest.gen";

import type { DeleteRequest } from "./delete-dialog";
import type { useThreadActions } from "./use-thread-actions";

const DeleteDialog = React.lazy(async () => await import("./delete-dialog"));
const ForwardDialog = React.lazy(async () => await import("./forward-dialog"));

export type ThreadDialog =
  | { message: ChatMessage; name: string; type: "report" }
  | { message: ChatMessage; type: "forward" }
  | { request: DeleteRequest; type: "delete" };

/** The one dialog a thread has open. It stays mounted while it closes. */
export const ThreadDialogs = ({
  dialog,
  isOpen,
  kind,
  onOpenChange,
  onRemove,
  viewerId,
}: {
  dialog: null | ThreadDialog;
  isOpen: boolean;
  kind: ConversationKind;
  onOpenChange: (isOpen: boolean) => void;
  onRemove: ReturnType<typeof useThreadActions>["remove"];
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const format = useFormatter();
  if (!dialog) return null;

  if (dialog.type === "report") {
    const { message, name } = dialog;

    return (
      <ReportDialog
        onOpenChange={onOpenChange}
        open={isOpen}
        preview={{
          meta: format.dateTime(new Date(message.createdAt), {
            dateStyle: "medium",
            timeStyle: "short",
          }),
          title: name,
        }}
        target={{
          id: String(message.id),
          pluginId: manifest.id,
          type: kind === "global" ? "chats.global_message" : "chats.message",
        }}
        typeLabel={t("report_type")}
      />
    );
  }

  return (
    <React.Suspense fallback={null}>
      {dialog.type === "forward" ? (
        <ForwardDialog
          isOpen={isOpen}
          key={`${dialog.message.id}:${dialog.message.version}`}
          message={dialog.message}
          onOpenChange={onOpenChange}
          viewerId={viewerId}
        />
      ) : (
        <DeleteDialog
          isOpen={isOpen}
          key={dialog.request.ids.join()}
          onDelete={onRemove}
          onOpenChange={onOpenChange}
          request={dialog.request}
        />
      )}
    </React.Suspense>
  );
};

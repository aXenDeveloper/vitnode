import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import React from "react";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { openConversation } from "@/client/dock-store";

const CreateGroupForm = React.lazy(
  async () => await import("./create-group-form"),
);

/** Namespaces the dialog renders with. */
export const CREATE_GROUP_NAMESPACES = [
  "@vitnode/chats.group",
  "@vitnode/chats.errors",
];

/** Creates a group and invites members to it. The new group opens unless `onCreated` says otherwise. */
export const CreateGroup = ({
  onCreated,
  onOpenChange,
  open,
}: {
  onCreated?: (conversation: Conversation) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("@vitnode/chats.group.create");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>
        <React.Suspense fallback={<FormFieldsPendingSkeleton rows={4} />}>
          <CreateGroupForm
            onCreated={conversation => {
              onOpenChange(false);
              if (onCreated) onCreated(conversation);
              else openConversation(conversation.id);
            }}
          />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};

export default CreateGroup;

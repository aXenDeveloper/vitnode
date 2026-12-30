import {
  ArrowCounterClockwiseIcon,
  SignOutIcon,
  TrashIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import {
  closeConversation,
  deleteGroup,
  leaveGroup,
  reopenConversation,
} from "@/client/api";
import { closeConversationWindow } from "@/client/dock-store";

import { useForgetConversation, useGroupAction } from "./use-group-action";

const DirectActions = ({ conversation }: { conversation: Conversation }) => {
  const t = useTranslations("@vitnode/chats.group.direct");
  const run = useGroupAction(conversation.id);
  const [isReopening, setIsReopening] = React.useState(false);

  if (conversation.capabilities.canReopen) {
    return (
      <Button
        className="self-start"
        isLoading={isReopening}
        onClick={() => {
          setIsReopening(true);
          void run(async () => await reopenConversation(conversation.id), {
            description: t("reopened_desc"),
            title: t("reopened"),
          }).finally(() => {
            setIsReopening(false);
          });
        }}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden="true" />
        {t("reopen")}
      </Button>
    );
  }
  if (conversation.status !== "open") return null;

  return (
    <ConfirmActionAlertDialog
      description={t("close_desc")}
      onSubmit={async ({ onClose }) => {
        const done = await run(
          async () => await closeConversation(conversation.id),
          { description: t("closed_desc"), title: t("closed") },
        );
        if (done) onClose();
      }}
      submitVariant="default"
      textSubmit={t("close_submit")}
      title={t("close_title")}
    >
      <Button className="self-start" size="sm" variant="outline">
        <XCircleIcon aria-hidden="true" weight="duotone" />
        {t("close")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

const GroupActions = ({
  conversation,
  onGone,
}: {
  conversation: Conversation;
  onGone: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.group");
  const run = useGroupAction(conversation.id);
  const forget = useForgetConversation();
  const name = conversation.name ?? "";
  const isOwner = conversation.viewer.role === "owner";
  const isAlone = conversation.memberCount <= 1;

  const gone = (onClose: () => void) => {
    onClose();
    closeConversationWindow(conversation.id);
    onGone();
    forget(conversation);
  };

  return (
    <div className="flex flex-col gap-2">
      {isOwner ? (
        <>
          {isAlone ? null : (
            <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
              {t("leave.owner")}
            </p>
          )}
          <ConfirmActionAlertDialog
            description={t("delete.desc")}
            onSubmit={async ({ onClose }) => {
              const done = await run(
                async () => await deleteGroup(conversation.id),
                {
                  description: t("delete.done_desc", { name }),
                  title: t("delete.done"),
                },
                { endsAccess: true },
              );
              if (done) gone(onClose);
            }}
            textSubmit={t("delete.submit")}
            title={t("delete.title", { name })}
          >
            <Button className="self-start" size="sm" variant="destructive">
              <TrashIcon aria-hidden="true" weight="duotone" />
              {t("delete.action")}
            </Button>
          </ConfirmActionAlertDialog>
        </>
      ) : (
        <ConfirmActionAlertDialog
          description={t("leave.desc")}
          onSubmit={async ({ onClose }) => {
            const done = await run(
              async () => await leaveGroup(conversation.id),
              {
                description: t("leave.done_desc", { name }),
                title: t("leave.done"),
              },
              { endsAccess: true },
            );
            if (done) gone(onClose);
          }}
          textSubmit={t("leave.submit")}
          title={t("leave.title", { name })}
        >
          <Button className="self-start" size="sm" variant="outline">
            <SignOutIcon aria-hidden="true" weight="duotone" />
            {t("leave.action")}
          </Button>
        </ConfirmActionAlertDialog>
      )}
    </div>
  );
};

/** Closing a direct chat, leaving a group or deleting it. Nothing for the global chat. */
export const LeaveActions = ({
  conversation,
  onGone,
}: {
  conversation: Conversation;
  /** The viewer is no longer in it: show something else. */
  onGone: () => void;
}) => {
  if (conversation.kind === "global") return null;

  return conversation.kind === "direct" ? (
    <DirectActions conversation={conversation} />
  ) : (
    <GroupActions conversation={conversation} onGone={onGone} />
  );
};

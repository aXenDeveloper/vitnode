import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  FlagIcon,
  InfoIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Conversation, WriteBlock } from "@/contract/conversations";

import {
  acceptRequest,
  declineRequest,
  reopenConversation,
} from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys, refreshInbox } from "@/client/queries";

const useConversationAction = (conversationId: number, viewerId: number) => {
  const queryClient = useQueryClient();
  const errorText = useChatsErrorText();
  const [pending, setPending] = React.useState<null | string>(null);

  const run = async (
    name: string,
    action: (id: number) => Promise<Conversation>,
    failure: string,
  ): Promise<boolean> => {
    setPending(name);
    try {
      const next = await action(conversationId);
      queryClient.setQueryData(
        chatsKeys.conversation(viewerId, conversationId),
        next,
      );
      void refreshInbox(queryClient, viewerId);

      return true;
    } catch (error) {
      toast.error(failure, { description: errorText(error) });

      return false;
    } finally {
      setPending(null);
    }
  };

  return { pending, run };
};

/** Stands where the composer would be while a request waits for the viewer's answer. */
export const RequestBar = ({
  conversationId,
  name,
  onReport,
  viewerId,
}: {
  conversationId: number;
  name: string;
  /** Left out when there is no message to report. */
  onReport?: () => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread.request");
  const { pending, run } = useConversationAction(conversationId, viewerId);

  return (
    <section
      aria-label={t("title", { name })}
      className="flex shrink-0 flex-col gap-3 border-t p-4"
    >
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-medium text-balance">
          {t("title", { name })}
        </p>
        <p className="text-muted-foreground text-sm">{t("desc")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={pending !== null}
          isLoading={pending === "accept"}
          onClick={() => void run("accept", acceptRequest, t("accept_failed"))}
          size="sm"
        >
          <CheckIcon aria-hidden />
          {t("accept")}
        </Button>
        <Button
          disabled={pending !== null}
          isLoading={pending === "decline"}
          onClick={async () => {
            if (await run("decline", declineRequest, t("decline_failed"))) {
              toast.success(t("declined"), {
                description: t("declined_desc", { name }),
              });
            }
          }}
          size="sm"
          variant="outline"
        >
          <XIcon aria-hidden />
          {t("decline")}
        </Button>
        {onReport && (
          <Button
            className="ms-auto"
            onClick={onReport}
            size="sm"
            variant="ghost"
          >
            <FlagIcon aria-hidden weight="duotone" />
            {t("report")}
          </Button>
        )}
      </div>
    </section>
  );
};

/** Why nobody can write here now. The neutral reasons never tell which one it is. */
export const WriteNotice = ({
  block,
  canReopen,
  conversationId,
  viewerId,
}: {
  block: Exclude<WriteBlock, "request_received">;
  canReopen: boolean;
  conversationId: number;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const { pending, run } = useConversationAction(conversationId, viewerId);

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t p-4">
      <p
        className="text-muted-foreground flex min-w-0 flex-1 basis-48 items-center gap-2 text-sm"
        role="status"
      >
        <InfoIcon aria-hidden className="size-4 shrink-0" weight="duotone" />
        {t(`blocked.${block}`)}
      </p>
      {canReopen && (
        <Button
          isLoading={pending !== null}
          onClick={() =>
            void run("reopen", reopenConversation, t("request.reopen_failed"))
          }
          size="sm"
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden />
          {t("blocked.reopen")}
        </Button>
      )}
    </div>
  );
};

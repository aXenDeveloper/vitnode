import {
  ArrowBendUpLeftIcon,
  PushPinSlashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { DateFormat } from "@vitnode/core/components/date-format";
import { Button } from "@vitnode/core/components/ui/button";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { setMessagePinned } from "@/client/api";
import { chatsKeys, pinsQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { displayName } from "@/ui/inbox/conversation-label";
import { ChatRichText, hasBodyText } from "@/ui/message/rich-text";

import { PartEmpty, PartError, PeopleSkeleton } from "./load-state";
import { useGroupAction } from "./use-group-action";

/** Messages pinned in a conversation, newest pin first as the server lists them. */
export const PinsTab = ({
  conversation,
  onJump,
}: {
  conversation: Conversation;
  onJump: (sequence: number) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group");
  const viewerId = useViewerId() ?? 0;
  const run = useGroupAction(conversation.id, [
    chatsKeys.pins(viewerId, conversation.id),
  ]);
  const query = useQuery(pinsQueryOptions(viewerId, conversation.id));

  if (query.isPending) return <PeopleSkeleton rows={2} />;
  if (query.isError) {
    return (
      <PartError
        isRetrying={query.isFetching}
        onRetry={() => void query.refetch()}
        text={t("pins.error")}
      />
    );
  }
  const { messages, people } = query.data;
  if (messages.length === 0) {
    return (
      <PartEmpty description={t("pins.empty_desc")} title={t("pins.empty")} />
    );
  }

  return (
    <ul className="flex flex-col divide-y">
      {messages.map(message => {
        const sender =
          message.senderId === null ? undefined : people[message.senderId];

        return (
          <li className="flex flex-col gap-1.5 py-3" key={message.id}>
            <p className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
              <span className="truncate font-medium">
                {sender ? displayName(sender) : t("details.unnamed")}
              </span>
              <span className="text-muted-foreground shrink-0">
                <DateFormat date={message.createdAt} />
              </span>
            </p>
            {message.body && hasBodyText(message.body) ? (
              <ChatRichText
                className="line-clamp-4 text-sm"
                content={message.body}
                flagPrefix={`pin:${message.id}`}
                people={people}
                viewerId={viewerId}
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                {t("pins.file", { count: message.files.length })}
              </p>
            )}
            <div className="flex gap-1">
              <Button
                onClick={() => {
                  onJump(message.sequence);
                }}
                size="xs"
                variant="secondary"
              >
                <ArrowBendUpLeftIcon aria-hidden="true" />
                {t("details.jump")}
              </Button>
              {conversation.capabilities.canPin ? (
                <Button
                  onClick={() =>
                    void run(
                      async () =>
                        await setMessagePinned(
                          {
                            conversationId: conversation.id,
                            messageId: message.id,
                          },
                          false,
                        ),
                      {
                        description: t("pins.unpinned_desc"),
                        title: t("pins.unpinned"),
                      },
                    )
                  }
                  size="xs"
                  variant="ghost"
                >
                  <PushPinSlashIcon aria-hidden="true" weight="duotone" />
                  {t("pins.unpin")}
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

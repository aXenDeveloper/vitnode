import {
  ArrowClockwiseIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { Bubble, BubbleContent } from "@vitnode/core/components/ui/bubble";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@vitnode/core/components/ui/message";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { useChatsErrorText } from "@/client/error-text";

import type { OutgoingRow as OutgoingRowData } from "../thread/thread-rows";

import { isFresh } from "../thread/fresh-messages";
import { useThread } from "../thread/thread-context";
import { MessageFiles } from "./message-files";
import { STILL_BUBBLE_CLASS } from "./message-row";
import { DeliveryStatus } from "./receipts";
import { ReplyQuote } from "./reply-quote";
import {
  ChatRichText,
  hasBodyText,
  hasCodeBlock,
  isLargeEmoji,
} from "./rich-text";

/** A message of the viewer's that the server has not confirmed yet. */
export const OutgoingRow = React.memo(function OutgoingRow({
  row,
}: {
  row: OutgoingRowData;
}) {
  const t = useTranslations("@vitnode/chats.thread");
  const format = useFormatter();
  const errorText = useChatsErrorText();
  const { commands, kind, people, viewerId } = useThread();
  const { outgoing } = row;
  const { body } = outgoing.input;
  const hasFailed = outgoing.status === "failed";
  const time = format.dateTime(new Date(outgoing.createdAt), {
    hour: "numeric",
    minute: "numeric",
  });
  const isPlainEmoji =
    isLargeEmoji(body) && !outgoing.replyTo && outgoing.files.length === 0;

  return (
    <Message
      align="end"
      aria-label={t("message_label", { name: t("you"), time })}
      className={row.isFirst ? "pt-3" : "pt-1"}
      role="group"
    >
      <MessageContent className="gap-1">
        <div className="flex w-full min-w-0 items-center gap-1 group-data-[align=end]/message:flex-row-reverse">
          <div
            className={cn(
              "flex max-w-4/5 min-w-0 flex-col items-end gap-1",
              hasCodeBlock(body) && "w-full",
            )}
          >
            <MessageFiles files={outgoing.files} />
            {(hasBodyText(body) || outgoing.replyTo) && (
              <Bubble
                align="end"
                className={cn(
                  "max-w-full",
                  hasCodeBlock(body) && "w-full",
                  !isFresh(row.key) && STILL_BUBBLE_CLASS,
                )}
                variant={isPlainEmoji ? "ghost" : "default"}
              >
                <BubbleContent className={cn(hasCodeBlock(body) && "w-full")}>
                  {outgoing.replyTo && (
                    <ReplyQuote className="mb-1.5" replyTo={outgoing.replyTo} />
                  )}
                  <ChatRichText
                    content={body}
                    flagPrefix={row.key}
                    people={people}
                    viewerId={viewerId}
                  />
                </BubbleContent>
              </Bubble>
            )}
          </div>
        </div>
        {hasFailed ? (
          <MessageFooter className="text-destructive h-auto min-h-5 flex-wrap gap-x-1.5 gap-y-1">
            <div className="flex items-start gap-1" role="alert">
              <WarningCircleIcon
                aria-hidden
                className="mt-px size-3.5 shrink-0"
                weight="duotone"
              />
              <div className="min-w-0">
                <p className="font-medium">{t("state.failed")}</p>
                {outgoing.error && <p>{errorText(outgoing.error)}</p>}
              </div>
            </div>
            <Button
              onClick={() => {
                commands.retry(outgoing.clientId);
              }}
              size="xs"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden />
              {t("state.retry")}
            </Button>
            <TooltipWithContent text={t("state.discard")}>
              <Button
                aria-label={t("state.discard")}
                onClick={() => {
                  commands.discard(outgoing.clientId);
                }}
                size="icon-xs"
                variant="ghost"
              >
                <TrashIcon aria-hidden weight="duotone" />
              </Button>
            </TooltipWithContent>
          </MessageFooter>
        ) : row.isLast ? (
          // The global chat never shows delivery state, not even to the sender.
          <MessageFooter className="h-5 gap-1.5">
            <time className="tabular-nums" dateTime={outgoing.createdAt}>
              {time}
            </time>
            {kind !== "global" && <DeliveryStatus state="sending" />}
          </MessageFooter>
        ) : null}
      </MessageContent>
    </Message>
  );
});

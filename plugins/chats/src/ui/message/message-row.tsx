import { EyeIcon, EyeSlashIcon, PushPinIcon } from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import { Bubble, BubbleContent } from "@vitnode/core/components/ui/bubble";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@vitnode/core/components/ui/message";
import { UserPreview } from "@vitnode/core/components/user-preview";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { Receipt } from "@/contract/conversations";

import type { MessageRow as MessageRowData } from "../thread/thread-rows";

import { TranslatedBody } from "../ai/translated-body";
import { isFresh } from "../thread/fresh-messages";
import { usePersonName, useThread } from "../thread/thread-context";
import { NOT_SHARED } from "./avatar-props";
import { ContextCard } from "./context-card";
import { useMessageFlag } from "./flags";
import { MessageFiles } from "./message-files";
import { MessageReactions } from "./message-reactions";
import { MessageToolbar } from "./message-toolbar";
import { deliveryStateOf, DeliveryStatus, SeenBy } from "./receipts";
import { ReplyQuote } from "./reply-quote";
import { hasBodyText, hasCodeBlock, isLargeEmoji } from "./rich-text";

/** Cancels the bubble's entrance for rows that only scrolled or loaded into view. */
export const STILL_BUBBLE_CLASS =
  "starting:translate-y-0 starting:scale-100 starting:opacity-100";

export const SenderAvatar = ({ senderId }: { senderId: null | number }) => {
  const { people } = useThread();
  const person = senderId === null ? undefined : people[senderId];

  return (
    <MessageAvatar>
      {person ? (
        <UserPreview decorative nameCode={person.nameCode}>
          <Avatar alt="" size={32} user={person} {...NOT_SHARED} />
        </UserPreview>
      ) : (
        <span aria-hidden className="bg-muted size-8" />
      )}
    </MessageAvatar>
  );
};

const IgnoredNote = ({ onShow }: { onShow: () => void }) => {
  const t = useTranslations("@vitnode/chats.thread.ignored");

  return (
    <Bubble className={STILL_BUBBLE_CLASS} variant="outline">
      <BubbleContent
        className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 pointer-coarse:min-h-11"
        render={<button onClick={onShow} type="button" />}
      >
        <span className="inline-flex items-center gap-1.5">
          <EyeSlashIcon
            aria-hidden
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("hidden")}
        </span>
        <span className="text-foreground inline-flex items-center gap-1 font-medium whitespace-nowrap">
          <EyeIcon aria-hidden className="size-3.5" weight="duotone" />
          {t("show")}
        </span>
      </BubbleContent>
    </Bubble>
  );
};

/**
 * One message with its sender, state and actions. `receipts` are passed only
 * to the row that shows them: the viewer's newest message, never in the
 * global chat.
 */
export const MessageRow = React.memo(function MessageRow({
  isSelected,
  receipts,
  row,
}: {
  isSelected: boolean;
  receipts: null | readonly Receipt[];
  row: MessageRowData;
}) {
  const t = useTranslations("@vitnode/chats.thread");
  const format = useFormatter();
  const nameOf = usePersonName();
  const { commands, isSelecting, kind, people, viewerId } = useThread();
  const { isFirst, isLast, isOwn, message } = row;
  const [isShown, toggleShown] = useMessageFlag(`message:${message.id}:shown`);
  const isCollapsed = message.isIgnored && !isShown;
  const align = isOwn ? "end" : "start";
  const name = isOwn ? t("you") : nameOf(message.senderId);
  const time = format.dateTime(new Date(message.createdAt), {
    hour: "numeric",
    minute: "numeric",
  });
  const hasPeople = kind !== "direct";
  const showsFooter =
    isLast ||
    message.editedAt !== null ||
    message.isPinned ||
    receipts !== null;
  const { body } = message;
  const isPlainEmoji =
    !!body &&
    isLargeEmoji(body) &&
    !message.replyTo &&
    !message.isForwarded &&
    message.files.length === 0;

  return (
    <Message
      align={align}
      aria-label={t("message_label", { name, time })}
      className={cn("gap-2", isFirst ? "pt-3" : "pt-1")}
      role="group"
    >
      {isSelecting && !message.isDeleted && (
        <Checkbox
          aria-label={t("select_message", { name, time })}
          checked={isSelected}
          className="relative my-auto shrink-0 after:absolute after:-inset-3.5"
          onCheckedChange={() => {
            commands.toggleSelected(message.id);
          }}
        />
      )}
      {!isOwn &&
        hasPeople &&
        (isLast ? (
          <SenderAvatar senderId={message.senderId} />
        ) : (
          <span aria-hidden className="w-8 shrink-0" />
        ))}

      <MessageContent className="gap-1">
        {!isOwn && hasPeople && isFirst && (
          <MessageHeader className="truncate">{name}</MessageHeader>
        )}

        <div className="flex w-full min-w-0 items-center gap-1 group-data-[align=end]/message:flex-row-reverse">
          {isCollapsed ? (
            <IgnoredNote
              onShow={() => {
                toggleShown(true);
              }}
            />
          ) : message.isDeleted ? (
            <Bubble
              align={align}
              className={STILL_BUBBLE_CLASS}
              variant="outline"
            >
              <BubbleContent className="text-muted-foreground italic">
                {t("deleted")}
              </BubbleContent>
            </Bubble>
          ) : (
            <div
              className={cn(
                "flex max-w-4/5 min-w-0 flex-col gap-1",
                isOwn ? "items-end" : "items-start",
                hasCodeBlock(body) && "w-full",
              )}
            >
              {message.context && <ContextCard card={message.context} />}
              <MessageFiles files={message.files} />
              {(hasBodyText(body) || message.replyTo) && (
                <Bubble
                  align={align}
                  className={cn(
                    "max-w-full",
                    hasCodeBlock(body) && "w-full",
                    !isFresh(row.key) && STILL_BUBBLE_CLASS,
                  )}
                  variant={
                    isPlainEmoji
                      ? "ghost"
                      : isOwn
                        ? "default"
                        : message.mentionsMe
                          ? "tinted"
                          : "muted"
                  }
                >
                  <BubbleContent className={cn(hasCodeBlock(body) && "w-full")}>
                    {message.isForwarded && (
                      <p className="mb-1 text-xs italic">{t("forwarded")}</p>
                    )}
                    {message.replyTo && (
                      <ReplyQuote
                        className="mb-1.5"
                        replyTo={message.replyTo}
                      />
                    )}
                    {hasBodyText(body) && (
                      <TranslatedBody
                        message={message}
                        people={people}
                        viewerId={viewerId}
                      />
                    )}
                  </BubbleContent>
                </Bubble>
              )}
              <MessageReactions align={align} message={message} />
            </div>
          )}
          {!isSelecting && !isCollapsed && !message.isDeleted && (
            <MessageToolbar message={message} name={name} />
          )}
        </div>

        {showsFooter && !message.isDeleted && (
          <MessageFooter className="h-5 gap-1.5">
            {message.isPinned && (
              <span className="inline-flex items-center gap-1">
                <PushPinIcon aria-hidden className="size-3" weight="duotone" />
                {t("pinned")}
              </span>
            )}
            {message.editedAt && <span>{t("edited")}</span>}
            {isLast && (
              <time className="tabular-nums" dateTime={message.createdAt}>
                {time}
              </time>
            )}
            {receipts &&
              (kind === "direct" ? (
                <DeliveryStatus
                  state={deliveryStateOf(message.sequence, receipts)}
                />
              ) : (
                <SeenBy receipts={receipts} sequence={message.sequence} />
              ))}
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
});

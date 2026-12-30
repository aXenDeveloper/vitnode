import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";

import { usePersonName, useThread } from "../thread/thread-context";

/** The quoted message above a reply. Selecting it jumps to the original. */
export const ReplyQuote = ({
  className,
  replyTo,
}: {
  className?: string;
  replyTo: NonNullable<ChatMessage["replyTo"]>;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const nameOf = usePersonName();
  const { commands } = useThread();

  if (replyTo.state === "unavailable") {
    return (
      <p
        className={cn(
          "border-s-2 border-current/40 ps-2 text-xs italic",
          className,
        )}
      >
        {t("reply.unavailable")}
      </p>
    );
  }

  const name = nameOf(replyTo.senderId);

  return (
    <button
      className={cn(
        "flex w-full max-w-full min-w-0 cursor-pointer touch-manipulation flex-col rounded-xs border-s-2 border-current/40 ps-2 text-start text-xs leading-snug hover:border-current/70 pointer-coarse:min-h-11 pointer-coarse:justify-center",
        className,
      )}
      onClick={() => {
        commands.jumpTo(replyTo.sequence);
      }}
      type="button"
    >
      <span className="sr-only">{t("reply.jump", { name })}</span>
      <span aria-hidden className="truncate font-medium">
        {name}
      </span>
      <span className="line-clamp-2 wrap-anywhere" dir="auto">
        {replyTo.preview || t("reply.file")}
      </span>
    </button>
  );
};

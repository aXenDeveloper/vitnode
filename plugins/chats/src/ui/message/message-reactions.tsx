import { BubbleReactions } from "@vitnode/core/components/ui/bubble";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";

import { useThread } from "../thread/thread-context";

/** Reactions on the bubble's lower edge. In the flow, so many of them wrap and push the next row. */
export const MessageReactions = ({
  align,
  message,
}: {
  align: "end" | "start";
  message: ChatMessage;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const { capabilities, commands } = useThread();
  if (message.reactions.length === 0) return null;

  return (
    <BubbleReactions
      align={align}
      aria-label={t("reactions.label")}
      className={cn(
        "relative bottom-auto -mt-3 max-w-[calc(100%-1.5rem)] translate-y-0 flex-wrap justify-start bg-transparent ring-0",
        align === "end"
          ? "start-auto end-3 self-end"
          : "start-3 end-auto self-start",
      )}
      role="group"
    >
      {message.reactions.map(({ count, emoji, mine }) => (
        <button
          aria-label={t(mine ? "reactions.remove" : "reactions.add", {
            count,
            emoji,
          })}
          aria-pressed={mine}
          className="bg-muted text-foreground ring-card aria-pressed:bg-accent aria-pressed:inset-ring-primary relative inline-flex h-6 min-w-6 touch-manipulation items-center justify-center gap-1 rounded-full px-2 text-xs font-medium tabular-nums ring-3 transition-transform duration-150 after:absolute after:inset-x-0 after:-inset-y-2.5 active:scale-95 disabled:cursor-default aria-pressed:inset-ring-1 motion-reduce:transition-none pointer-coarse:min-w-11 pointer-fine:after:hidden"
          disabled={!capabilities.canReact}
          key={emoji}
          onClick={() => {
            commands.react(message, emoji);
          }}
          type="button"
        >
          <span aria-hidden className="text-sm leading-none">
            {emoji}
          </span>
          <SlidingNumber aria-hidden value={count} />
        </button>
      ))}
    </BubbleReactions>
  );
};

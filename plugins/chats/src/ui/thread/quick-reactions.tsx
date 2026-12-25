import { SmileyIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🎉"] as const;

/** The usual reactions in one tap, and a button for all the others. */
export const QuickReactions = ({
  message,
  onMore,
  onReact,
}: {
  message: ChatMessage;
  onMore: () => void;
  onReact: (emoji: string) => void;
}) => {
  const t = useTranslations("@vitnode/chats.thread.actions");

  return (
    <div className="flex items-center justify-between py-1 pointer-coarse:px-3 pointer-coarse:py-2">
      {QUICK_REACTIONS.map(emoji => (
        <Button
          aria-label={t("react", { emoji })}
          aria-pressed={message.reactions.some(
            reaction => reaction.emoji === emoji && reaction.mine,
          )}
          className="aria-pressed:bg-accent text-lg pointer-coarse:size-11 pointer-coarse:text-2xl"
          key={emoji}
          onClick={() => {
            onReact(emoji);
          }}
          size="icon-sm"
          variant="ghost"
        >
          <span aria-hidden>{emoji}</span>
        </Button>
      ))}
      <Button
        aria-label={t("react_more")}
        className="pointer-coarse:size-11"
        onClick={onMore}
        size="icon-sm"
        variant="ghost"
      >
        <SmileyIcon aria-hidden weight="duotone" />
      </Button>
    </div>
  );
};

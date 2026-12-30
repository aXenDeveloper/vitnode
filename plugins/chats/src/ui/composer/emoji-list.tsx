import type { EmojiItem } from "@tiptap/extension-emoji";

import {
  SUGGESTION_POPUP_CLASS,
  useSuggestionList,
} from "@vitnode/core/components/tiptap/suggestion-popup";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { SuggestionPopupProps } from "./suggestion-popup";

import { SuggestionOption } from "./suggestion-option";

/** Emoji matching what follows the colon; nothing at all when none do, so “:)” stays text. */
export const EmojiList = ({
  command,
  items,
  ref,
  textbox,
}: SuggestionPopupProps<EmojiItem, EmojiItem>) => {
  const t = useTranslations("@vitnode/chats.composer");
  const { activeIndex, listId, listRef, optionIdOf, setActiveIndex } =
    useSuggestionList({ items, onSelect: command, ref, textbox });
  if (items.length === 0) return null;

  return (
    <div
      aria-label={t("emoji.suggestions")}
      className={cn(
        SUGGESTION_POPUP_CLASS,
        "flex max-h-56 flex-col overflow-y-auto p-1",
      )}
      id={listId}
      ref={listRef}
      role="listbox"
    >
      {items.map((item, index) => (
        <SuggestionOption
          id={optionIdOf(index)}
          isActive={index === activeIndex}
          key={item.name}
          onHover={() => setActiveIndex(index)}
          onSelect={() => command(item)}
        >
          <span aria-hidden className="text-lg leading-none">
            {item.emoji}
          </span>
          <span className="truncate">:{item.shortcodes[0]}:</span>
        </SuggestionOption>
      ))}
    </div>
  );
};

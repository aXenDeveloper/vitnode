import type { EmojiItem } from "@tiptap/extension-emoji";
import type { SuggestionProps } from "@tiptap/suggestion";

import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  fadePickedSuggestion,
  SUGGESTION_POPUP_CLASS,
  type SuggestionListRef,
  useSuggestionList,
} from "../suggestion-popup";

export type EmojiSuggestionListRef = SuggestionListRef;

export const EmojiSuggestionList = ({
  command,
  items,
  ref,
  textbox,
}: Pick<SuggestionProps<EmojiItem>, "command" | "items"> & {
  ref?: React.Ref<EmojiSuggestionListRef>;
  textbox?: HTMLElement;
}) => {
  const t = useTranslations("core.global.editor.emoji");
  const select = (item: EmojiItem) => command({ name: item.name });
  const { activeIndex, listId, listRef, optionIdOf, setActiveIndex } =
    useSuggestionList({ items, onSelect: select, ref, textbox });

  if (items.length === 0) {
    return (
      <div
        className={cn(
          SUGGESTION_POPUP_CLASS,
          "text-muted-foreground p-3 text-sm",
        )}
        role="status"
      >
        {t("empty")}
      </div>
    );
  }

  return (
    <div
      aria-label={t("label")}
      className={cn(
        SUGGESTION_POPUP_CLASS,
        "flex max-h-64 flex-col gap-1 overflow-y-auto p-1",
      )}
      id={listId}
      ref={listRef}
      role="listbox"
    >
      {items.map((item, index) => (
        <button
          aria-selected={index === activeIndex}
          className={cn(
            "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm",
            index === activeIndex && "bg-accent text-accent-foreground",
          )}
          data-active={index === activeIndex}
          id={optionIdOf(index)}
          key={item.name}
          onClick={event => {
              fadePickedSuggestion(event);
              select(item);
            }}
          onMouseEnter={() => setActiveIndex(index)}
          role="option"
          type="button"
        >
          <span aria-hidden className="text-lg leading-none">
            {item.fallbackImage && !item.emoji ? (
              <img alt="" className="size-5" src={item.fallbackImage} />
            ) : (
              item.emoji
            )}
          </span>
          <span className="truncate">:{item.shortcodes[0]}:</span>
        </button>
      ))}
    </div>
  );
};

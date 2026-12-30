import { UsersIcon } from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import {
  SUGGESTION_POPUP_CLASS,
  useSuggestionList,
} from "@vitnode/core/components/tiptap/suggestion-popup";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { MentionChoice } from "./mention";
import type { SuggestionPopupProps } from "./suggestion-popup";

import { NOT_SHARED } from "../message/avatar-props";
import { SuggestionOption } from "./suggestion-option";
import { useMentionable } from "./use-mentionable";

/** Members of the conversation to mention, and `@all` for those allowed to use it. */
export const MentionList = ({
  command,
  query,
  ref,
  textbox,
}: SuggestionPopupProps<never, MentionChoice>) => {
  const t = useTranslations("@vitnode/chats.composer.mention");
  const { canMentionAll, isPending, people } = useMentionable(query);
  const allLabel = t("all");
  const items = React.useMemo<MentionChoice[]>(() => {
    const term = query.trim().toLocaleLowerCase();
    const isAll =
      canMentionAll &&
      ("all".startsWith(term) || allLabel.toLocaleLowerCase().startsWith(term));

    return [
      ...people.map(person => ({ kind: "member" as const, person })),
      ...(isAll ? [{ kind: "all" as const }] : []),
    ];
  }, [allLabel, canMentionAll, people, query]);
  const { activeIndex, listId, listRef, optionIdOf, setActiveIndex } =
    useSuggestionList({ items, onSelect: command, ref, textbox });

  if (items.length === 0) {
    if (query !== "" && !isPending) return null;

    return (
      <p
        className={cn(
          SUGGESTION_POPUP_CLASS,
          "text-muted-foreground p-3 text-sm",
        )}
        role="status"
      >
        {isPending ? t("loading") : t("empty")}
      </p>
    );
  }

  return (
    <div
      aria-label={t("label")}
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
          key={item.kind === "all" ? "all" : item.person.id}
          onHover={() => setActiveIndex(index)}
          onSelect={() => command(item)}
        >
          {item.kind === "all" ? (
            <>
              <span
                aria-hidden
                className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-full"
              >
                <UsersIcon className="size-3.5" weight="duotone" />
              </span>
              <span className="font-medium">@{allLabel}</span>
              <span className="text-muted-foreground truncate text-xs">
                {t("all_desc")}
              </span>
            </>
          ) : (
            <>
              <Avatar
                alt=""
                aria-hidden
                size={24}
                user={item.person}
                {...NOT_SHARED}
              />
              <span className="truncate font-medium">
                {item.person.fullName ?? item.person.name}
              </span>
              <span className="text-muted-foreground truncate text-xs">
                @{item.person.nameCode}
              </span>
            </>
          )}
        </SuggestionOption>
      ))}
    </div>
  );
};

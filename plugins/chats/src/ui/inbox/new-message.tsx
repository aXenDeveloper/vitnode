import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { contactsQueryOptions } from "@/client/queries";

import { useDelayed } from "../use-delayed";
import { displayName } from "./conversation-label";
import { SearchInput } from "./search-input";

/** Picks the member to write to. Lists only members the viewer may write to. */
export const NewMessage = ({
  onPick,
  viewerId,
}: {
  onPick: (person: ContentPublicPerson) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const [text, setText] = React.useState("");
  const list = React.useRef<HTMLUListElement>(null);
  const search = useDelayed(text.trim());
  const query = useQuery({
    ...contactsQueryOptions({ purpose: "direct", search, viewerId }),
    placeholderData: keepPreviousData,
  });

  /** Arrow keys walk the results without leaving the keyboard. */
  const step = (event: React.KeyboardEvent, offset: number): void => {
    const rows = [...(list.current?.querySelectorAll("button") ?? [])];
    const index = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = rows[index === -1 && offset < 0 ? -1 : index + offset];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === "ArrowDown") step(event, 1);
    if (event.key === "ArrowUp") step(event, -1);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b p-2">
        <SearchInput
          autoFocus
          label={t("compose.search")}
          onChange={setText}
          onKeyDown={onKeyDown}
          placeholder={t("compose.placeholder")}
          value={text}
        />
      </div>
      <div
        aria-busy={query.isFetching}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5"
      >
        {query.isPending ? (
          <div aria-hidden="true" className="flex flex-col">
            {[0, 1, 2, 3].map(index => (
              <div className="flex items-center gap-3 px-2 py-2" key={index}>
                <Skeleton className="size-8 rounded-full" />
                <Skeleton className="h-3.5 w-32" />
              </div>
            ))}
          </div>
        ) : query.data === undefined ? (
          <div className="flex flex-col items-start gap-2 p-2" role="alert">
            <p className="text-sm leading-relaxed">{t("compose.error")}</p>
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              size="sm"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" />
              {t("retry")}
            </Button>
          </div>
        ) : query.data.people.length === 0 ? (
          <p className="text-muted-foreground p-2 text-sm leading-relaxed text-pretty wrap-anywhere">
            {search
              ? t("compose.empty_search", { search })
              : t("compose.empty")}
          </p>
        ) : (
          <ul
            aria-label={t("compose.results")}
            className={cn(
              "flex flex-col gap-0.5 transition-opacity duration-150",
              query.isPlaceholderData && "opacity-60",
            )}
            ref={list}
          >
            {query.data.people.map(person => (
              <li key={person.id}>
                <button
                  className="hover:bg-accent focus-visible:outline-ring flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-start transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:min-h-11"
                  onClick={() => onPick(person)}
                  onKeyDown={onKeyDown}
                  type="button"
                >
                  <Avatar alt="" size={32} user={person} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">
                      {displayName(person)}
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      @{person.nameCode}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

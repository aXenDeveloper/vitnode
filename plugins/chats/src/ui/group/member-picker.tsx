import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { Button } from "@vitnode/core/components/ui/button";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@vitnode/core/components/ui/input-group";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { contactsQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { useDelayed } from "@/ui/use-delayed";

/**
 * Picks members to invite to a group. Lists only people who accept invitations
 * from the viewer; `max` is how many more seats there are.
 */
export const MemberPicker = ({
  conversationId,
  max,
  onChange,
  people,
}: {
  /** The group they are invited to; its members are left out. */
  conversationId?: number;
  max: number;
  onChange: (people: ContentPublicPerson[]) => void;
  people: readonly ContentPublicPerson[];
}) => {
  const t = useTranslations("@vitnode/chats.group.picker");
  const viewerId = useViewerId() ?? 0;
  const id = React.useId();
  const [text, setText] = React.useState("");
  const search = useDelayed(text.trim());
  const query = useQuery({
    ...contactsQueryOptions({
      conversationId,
      purpose: "group",
      search,
      viewerId,
    }),
    placeholderData: keepPreviousData,
  });
  const chosen = new Set(people.map(person => person.id));
  const isFull = people.length >= max;

  const toggle = (person: ContentPublicPerson) => {
    onChange(
      chosen.has(person.id)
        ? people.filter(other => other.id !== person.id)
        : [...people, person],
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium" htmlFor={id}>
          {t("label")}
        </label>
        <span
          aria-live="polite"
          className={cn(
            "text-xs tabular-nums",
            isFull ? "text-warn" : "text-muted-foreground",
          )}
        >
          {t("count", { count: people.length, max })}
        </span>
      </div>

      {people.length > 0 ? (
        <ul className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto overscroll-contain">
          {people.map(person => (
            <li key={person.id}>
              <Button
                aria-label={t("remove", { name: person.name })}
                className="max-w-48"
                onClick={() => {
                  toggle(person);
                }}
                size="xs"
                type="button"
                variant="secondary"
              >
                <span className="truncate">{person.name}</span>
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <InputGroup>
        <InputGroupAddon>
          <MagnifyingGlassIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          autoComplete="off"
          enterKeyHint="search"
          id={id}
          onChange={event => {
            setText(event.target.value);
          }}
          onKeyDown={event => {
            // Enter would send the form around the picker.
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder={t("placeholder")}
          type="search"
          value={text}
        />
      </InputGroup>

      <div
        aria-busy={query.isFetching}
        className="max-h-56 overflow-y-auto overscroll-contain rounded-md border"
      >
        {query.isPending ? (
          <div className="flex flex-col gap-3 p-3">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-7 w-44" />
          </div>
        ) : query.isError ? (
          <div className="flex flex-col items-start gap-2 p-3" role="alert">
            <p className="text-sm leading-relaxed">{t("error")}</p>
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              size="sm"
              type="button"
              variant="outline"
            >
              {t("retry")}
            </Button>
          </div>
        ) : query.data.people.length === 0 ? (
          <p className="text-muted-foreground p-3 text-sm leading-relaxed text-pretty">
            {search ? t("empty_search", { search }) : t("empty")}
          </p>
        ) : (
          <ul aria-label={t("results")} className="flex flex-col p-1">
            {query.data.people.map(person => {
              const isChosen = chosen.has(person.id);

              return (
                <li key={person.id}>
                  <label
                    className={cn(
                      "hover:bg-muted flex cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-sm pointer-coarse:min-h-11",
                      isFull && !isChosen && "cursor-not-allowed opacity-60",
                    )}
                    htmlFor={`${id}-${person.id}`}
                  >
                    <Avatar alt="" size={28} user={person} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">
                        {person.name}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        @{person.nameCode}
                      </span>
                    </span>
                    <Checkbox
                      checked={isChosen}
                      disabled={isFull && !isChosen}
                      id={`${id}-${person.id}`}
                      onCheckedChange={() => {
                        toggle(person);
                      }}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {isFull ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          {t("full", { max: max + 1 })}
        </p>
      ) : null}
    </div>
  );
};

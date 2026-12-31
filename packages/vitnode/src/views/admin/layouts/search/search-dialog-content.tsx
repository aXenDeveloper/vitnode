import {
  MagnifyingGlassMinusIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { OptionsError } from "@/components/options-error";
import { AutoHeight } from "@/components/ui/auto-height";
import { EmptyMessage } from "@/components/ui/empty";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import {
  searchHighlightPattern,
  searchHighlightWords,
} from "@/views/search/search-highlight";
import { SearchKeyHints } from "@/views/search/search-key-hints";
import { SearchResultGroup } from "@/views/search/search-result-group";

import type { AdminSearchNavItem } from "./flatten-nav";
import type { PaletteEntry, PaletteEntryGroups } from "./palette-entries";
import type { AdminUserSearch } from "./search-users";

import { isExternalHref } from "../normalize-url";
import { MIN_USERS_QUERY_LENGTH } from "./constants";
import { paletteCompletion, paletteEntryGroups } from "./palette-entries";
import { PageRow, UserRow } from "./palette-rows";
import { readRecentPages, rememberRecentPage } from "./recent-pages";
import { usePaletteUsers } from "./use-palette-users";

const SKELETON_ROWS = ["a", "b"];

const optionDomId = (listId: string, id: string) =>
  `${listId}-${id.replace(/[^\w-]/g, "_")}`;

const PaletteInput = ({
  activeDomId,
  expanded,
  ghost,
  listId,
  onKeyDown,
  onQueryChange,
  query,
}: {
  activeDomId: string | undefined;
  expanded: boolean;
  /** The rest of the title that Tab completes, shown after the caret. */
  ghost: string;
  listId: string;
  onKeyDown: React.KeyboardEventHandler<HTMLInputElement>;
  onQueryChange: (query: string) => void;
  query: string;
}) => {
  const t = useTranslations("admin.global");

  return (
    <div className="flex h-14 items-center gap-3 px-4 sm:h-16 sm:px-5">
      <MagnifyingGlassIcon
        aria-hidden
        className="text-muted-foreground size-5 shrink-0 sm:size-6"
        weight="duotone"
      />
      <div className="relative min-w-0 flex-1">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-lg whitespace-pre sm:text-xl"
        >
          <span className="invisible">{query}</span>
          <span className="text-muted-foreground/50">{ghost}</span>
        </span>
        <input
          aria-activedescendant={activeDomId}
          aria-autocomplete="both"
          aria-controls={listId}
          aria-expanded={expanded}
          aria-label={t("search.label")}
          autoComplete="off"
          // Opened on demand, and typing here is all the palette is for.
          // react-doctor-disable-next-line react-doctor/no-autofocus
          autoFocus
          className="placeholder:text-muted-foreground relative w-full bg-transparent text-lg outline-none sm:text-xl"
          maxLength={100}
          onChange={event => onQueryChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("search.placeholder")}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />
      </div>
      {ghost && (
        <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs max-sm:hidden">
          <Kbd>Tab</Kbd>
          {t("search.complete")}
        </span>
      )}
    </div>
  );
};

const PaletteList = ({
  groups: { pageEntries, recentEntries, userEntries },
  listId,
  query,
  rowPropsOf,
}: {
  groups: PaletteEntryGroups;
  listId: string;
  query: string;
  rowPropsOf: (entry: PaletteEntry) => {
    active: boolean;
    optionProps: React.HTMLAttributes<HTMLDivElement>;
    pattern: null | RegExp;
  };
}) => {
  const t = useTranslations("admin.global");

  const renderPages = (list: PaletteEntry[]) =>
    list.map(
      entry =>
        entry.kind === "page" && (
          <PageRow
            item={entry.item}
            key={entry.id}
            query={query}
            {...rowPropsOf(entry)}
          />
        ),
    );

  return (
    <div
      aria-label={t("search.label")}
      className="flex flex-col gap-2"
      id={listId}
      role="listbox"
    >
      {recentEntries.length > 0 && (
        <SearchResultGroup label={t("search.recent")}>
          {renderPages(recentEntries)}
        </SearchResultGroup>
      )}

      {pageEntries.length > 0 && (
        <SearchResultGroup
          label={query ? t("search.results") : t("search.jump_to")}
        >
          {renderPages(pageEntries)}
        </SearchResultGroup>
      )}

      {userEntries.length > 0 && (
        <SearchResultGroup label={t("nav.users.title")}>
          {userEntries.map(
            entry =>
              entry.kind === "user" && (
                <UserRow
                  key={entry.id}
                  user={entry.user}
                  {...rowPropsOf(entry)}
                />
              ),
          )}
        </SearchResultGroup>
      )}
    </div>
  );
};

const UsersSkeleton = () => (
  <div aria-hidden className="flex flex-col gap-1 p-1">
    {SKELETON_ROWS.map(id => (
      <div className="flex items-center gap-3 p-1" key={id}>
        <Skeleton className="size-9 shrink-0 rounded-full" />
        <Skeleton className="h-4 w-full rounded-sm" />
      </div>
    ))}
  </div>
);

export interface SearchAdminDialogContentProps {
  items: AdminSearchNavItem[];
  onNavigate: (href: string) => void;
  open: boolean;

  /**
   * Reads members for the palette's users group. Omit to search pages only;
   * it is skipped for admins without `users.canView`.
   */
  searchUsers?: AdminUserSearch;
}

/**
 * The AdminCP command palette: pages, settings screens and members, ranked as
 * you type and matched in every installed language.
 */
export const SearchAdminDialogContent = ({
  items,
  onNavigate,
  open,
  searchUsers,
}: SearchAdminDialogContentProps) => {
  const t = useTranslations("admin.global");
  const listId = React.useId();

  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [recentHrefs] = React.useState(readRecentPages);

  const trimmedQuery = query.trim();
  const {
    debounceUsersQuery,
    hasFailed,
    isWaiting,
    refetch: refetchUsers,
    showHint: showUsersHint,
    users,
  } = usePaletteUsers({ open, query: trimmedQuery, searchUsers });

  const groups = React.useMemo(
    () =>
      paletteEntryGroups({ items, query: trimmedQuery, recentHrefs, users }),
    [items, recentHrefs, trimmedQuery, users],
  );
  const { pageEntries, recentEntries, userEntries } = groups;

  const entries = [...recentEntries, ...pageEntries, ...userEntries];
  const activePosition = Math.max(0, Math.min(activeIndex, entries.length - 1));
  const activeEntry = entries[activePosition];
  const activeDomId = activeEntry
    ? optionDomId(listId, activeEntry.id)
    : undefined;

  const completion = paletteCompletion(query, pageEntries[0]);
  const ghost = completion ? completion.slice(query.length) : "";

  const pattern = searchHighlightPattern(searchHighlightWords(trimmedQuery));
  const isLoadingUsers = isWaiting && !userEntries.length;
  const hasUsersFailed = hasFailed && !isLoadingUsers;
  const isEmpty = !entries.length && !isLoadingUsers && !hasUsersFailed;

  const changeQuery = (value: string) => {
    setQuery(value);
    setActiveIndex(0);
    debounceUsersQuery(value);
  };

  const select = (entry: PaletteEntry) => {
    debounceUsersQuery.cancel();

    if (entry.kind === "user") {
      onNavigate(`/admin/core/users/${entry.user.id}`);

      return;
    }

    const { href, isOpenInNewTab } = entry.item;
    rememberRecentPage(href);

    if (isOpenInNewTab) {
      window.open(href, "_blank", "noopener,noreferrer");

      return;
    }
    if (isExternalHref(href)) {
      window.location.assign(href);

      return;
    }

    onNavigate(href);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter and arrows confirm or move an IME candidate while composing.
    if (event.nativeEvent.isComposing) return;
    const atEnd = event.currentTarget.selectionStart === query.length;
    const accepts =
      (event.key === "Tab" && !event.shiftKey) ||
      (event.key === "ArrowRight" && atEnd);

    if (accepts && completion) {
      event.preventDefault();
      changeQuery(completion);

      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next =
        event.key === "ArrowDown"
          ? Math.min(activePosition + 1, entries.length - 1)
          : Math.max(activePosition - 1, 0);
      const nextEntry = entries[next];
      setActiveIndex(next);
      if (nextEntry) {
        document
          .getElementById(optionDomId(listId, nextEntry.id))
          ?.scrollIntoView({ block: "nearest" });
      }
    } else if (event.key === "Enter" && activeEntry) {
      event.preventDefault();
      select(activeEntry);
    }
  };

  const rowPropsOf = (entry: PaletteEntry) => ({
    active: activeEntry?.id === entry.id,
    optionProps: {
      "aria-selected": activeEntry?.id === entry.id,
      id: optionDomId(listId, entry.id),
      onClick: () => select(entry),
      onMouseMove: () => setActiveIndex(entries.indexOf(entry)),
      role: "option",
    },
    pattern,
  });

  return (
    <div
      className="bg-muted text-popover-foreground ring-border flex flex-col rounded-xl p-1 shadow-xl ring-1"
      data-page-transition="fade"
    >
      <div className="bg-popover ring-border overflow-hidden rounded-lg shadow-xs ring-1">
        <PaletteInput
          activeDomId={activeDomId}
          expanded={entries.length > 0}
          ghost={ghost}
          listId={listId}
          onKeyDown={handleKeyDown}
          onQueryChange={changeQuery}
          query={query}
        />

        <div aria-live="polite" className="sr-only">
          {isLoadingUsers
            ? t("search.searching_users")
            : trimmedQuery
              ? t("search.count", { count: entries.length })
              : null}
        </div>

        <AutoHeight>
          <div className="max-h-[min(28rem,60dvh,calc(88dvh-8rem))] overflow-y-auto overscroll-contain border-t p-2">
            {isEmpty && (
              <EmptyMessage
                illustration="search"
                icon={<MagnifyingGlassMinusIcon aria-hidden weight="duotone" />}
                role="status"
              >
                {t("search.no_results", { term: trimmedQuery })}
              </EmptyMessage>
            )}

            <PaletteList
              groups={groups}
              listId={listId}
              query={trimmedQuery}
              rowPropsOf={rowPropsOf}
            />

            {isLoadingUsers && <UsersSkeleton />}

            {hasUsersFailed && (
              <OptionsError onRetry={() => void refetchUsers()} />
            )}

            {showUsersHint && (
              <p className="text-muted-foreground px-2 pt-2 pb-1 text-xs leading-relaxed">
                {t("search.hint", { count: MIN_USERS_QUERY_LENGTH })}
              </p>
            )}
          </div>
        </AutoHeight>
      </div>

      <SearchKeyHints
        labels={{
          close: t("search.close"),
          keyDown: t("search.key_down"),
          keyEnter: t("search.key_enter"),
          keyUp: t("search.key_up"),
          navigate: t("search.navigate"),
          open: t("search.open"),
        }}
      />
    </div>
  );
};

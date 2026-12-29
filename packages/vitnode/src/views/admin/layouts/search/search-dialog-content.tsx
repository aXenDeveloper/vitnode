import {
  MagnifyingGlassMinusIcon,
  ArrowUpRightIcon,
  ListIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { REMEMBERED_INTEGRATION_ID } from "@vitnode/api/lib/cookie-consent-state";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { cn } from "cn";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { OptionsError } from "@/components/options-error";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { AutoHeight } from "@/components/ui/auto-height";
import { EmptyMessage } from "@/components/ui/empty";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { canUseCookieConsentIntegration } from "@/lib/cookie-consent/store";
import {
  searchHighlightPattern,
  searchHighlightWords,
} from "@/views/search/search-highlight";
import { SearchHighlightText } from "@/views/search/search-highlight-text";
import { SearchKeyHints } from "@/views/search/search-key-hints";

import type { AdminSearchNavItem } from "./flatten-nav";
import type { AdminSearchUser, AdminUserSearch } from "./search-users";

import { isExternalHref, normalizeUrl } from "../normalize-url";
import {
  MAX_SEARCH_RESULTS,
  MIN_USERS_QUERY_LENGTH,
  USERS_DEBOUNCE_MS,
} from "./constants";
import { adminSearchMatchedAltTitle, rankAdminSearchItems } from "./rank";
import { adminSearchUsersQueryKey } from "./search-users";
import { splitResultBudget } from "./split-results";

const RECENT_PAGES_KEY = "vitnode-admin-search-recent";
const MAX_RECENT_PAGES = 4;
const SKELETON_ROWS = ["a", "b"];

type PaletteEntry =
  | { id: string; item: AdminSearchNavItem; kind: "page" }
  | { id: string; kind: "user"; user: AdminSearchUser };

const readRecentPages = (): string[] => {
  try {
    const raw = window.localStorage.getItem(RECENT_PAGES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];

    return Array.isArray(parsed)
      ? parsed
          .filter(entry => typeof entry === "string")
          .slice(0, MAX_RECENT_PAGES)
      : [];
  } catch {
    return [];
  }
};

const rememberRecentPage = (href: string) => {
  // Optional storage: only with consent (AdminCP → System → Cookies & privacy).
  if (!canUseCookieConsentIntegration(REMEMBERED_INTEGRATION_ID)) return;
  try {
    window.localStorage.setItem(
      RECENT_PAGES_KEY,
      JSON.stringify(
        [href, ...readRecentPages().filter(entry => entry !== href)].slice(
          0,
          MAX_RECENT_PAGES,
        ),
      ),
    );
  } catch {
    return;
  }
};

const pageEntry = (item: AdminSearchNavItem): PaletteEntry => ({
  id: `page-${normalizeUrl(item.href)}`,
  item,
  kind: "page",
});

const optionDomId = (listId: string, id: string) =>
  `${listId}-${id.replace(/[^\w-]/g, "_")}`;

const IconTile = ({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) => (
  <span
    aria-hidden
    className={cn(
      "flex size-9 shrink-0 items-center justify-center rounded-md transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-4",
      active
        ? "bg-popover text-foreground ring-border ring-1"
        : "bg-muted text-muted-foreground",
    )}
  >
    {children}
  </span>
);

const PageRow = ({
  active,
  item,
  optionProps,
  pattern,
  query,
}: {
  active: boolean;
  item: AdminSearchNavItem;
  optionProps: React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
  query: string;
}) => {
  const altTitle = adminSearchMatchedAltTitle(item, query);
  const context = [item.groupTitle, item.parentTitle]
    .filter(Boolean)
    .join(" › ");
  const external = item.isOpenInNewTab === true || isExternalHref(item.href);

  return (
    <div
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2",
        active && "bg-accent text-accent-foreground",
      )}
      {...optionProps}
    >
      <IconTile active={active}>
        {item.icon ?? <ListIcon aria-hidden />}
      </IconTile>
      <span className="flex min-h-9 min-w-0 flex-1 flex-col justify-center">
        <span className="flex min-w-0 items-baseline gap-2 text-sm">
          <span className="text-foreground min-w-0 truncate font-medium">
            <SearchHighlightText pattern={pattern} text={item.title} />
          </span>
          {altTitle && (
            <span
              className="text-muted-foreground flex min-w-0 shrink items-baseline gap-1 text-xs"
              lang={altTitle.locale}
            >
              <span className="bg-muted rounded-sm px-1 font-medium uppercase">
                {altTitle.locale}
              </span>
              <span className="truncate">
                <SearchHighlightText pattern={pattern} text={altTitle.title} />
              </span>
            </span>
          )}
          <span className="text-muted-foreground ms-auto flex max-w-2/5 shrink-0 items-center gap-1 text-xs">
            <span className="truncate">{context}</span>
            {external && (
              <ArrowUpRightIcon aria-hidden className="size-3.5 shrink-0" />
            )}
          </span>
        </span>
        {item.description && (
          <span
            aria-hidden={!active}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-150 ease-out motion-reduce:transition-none",
              active
                ? "grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0",
            )}
          >
            <span className="min-h-0 overflow-hidden">
              <span className="text-muted-foreground line-clamp-2 pt-0.5 text-sm leading-relaxed">
                {item.description}
              </span>
            </span>
          </span>
        )}
      </span>
    </div>
  );
};

const UserRow = ({
  active,
  optionProps,
  pattern,
  user,
}: {
  active: boolean;
  optionProps: React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
  user: AdminSearchUser;
}) => (
  <div
    className={cn(
      "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2",
      active && "bg-accent text-accent-foreground",
    )}
    {...optionProps}
  >
    <Avatar size={36} user={user} />
    <span className="flex min-w-0 flex-1 items-baseline gap-2 text-sm">
      <span className="text-foreground min-w-0 truncate font-medium">
        <SearchHighlightText pattern={pattern} text={user.name} />
      </span>
      <span className="text-muted-foreground ms-auto shrink-0 truncate text-xs">
        @{user.nameCode}
      </span>
    </span>
  </div>
);

const ResultGroup = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => {
  const labelId = React.useId();

  return (
    <div
      aria-labelledby={labelId}
      className="flex flex-col gap-0.5"
      role="group"
    >
      <div
        className="text-muted-foreground px-2 pt-1 pb-1.5 text-xs font-medium"
        id={labelId}
      >
        {label}
      </div>
      {children}
    </div>
  );
};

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
  const [usersQuery, setUsersQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [recentHrefs] = React.useState(readRecentPages);

  const debounceUsersQuery = useDebouncedCallback(
    setUsersQuery,
    USERS_DEBOUNCE_MS,
  );

  const canViewUsers = useAdminStaffPermission(
    coreStaffPermissions.admin.users.canView,
  );

  const trimmedQuery = query.trim();
  const hasUserSearch = canViewUsers && searchUsers !== undefined;
  const trimmedUsersQuery = usersQuery.trim();
  const canSearchUsers =
    open &&
    hasUserSearch &&
    trimmedQuery.length >= MIN_USERS_QUERY_LENGTH &&
    trimmedUsersQuery.length >= MIN_USERS_QUERY_LENGTH;

  const {
    data: users,
    isError: isUsersError,
    isFetching: isFetchingUsers,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: adminSearchUsersQueryKey(trimmedUsersQuery),
    queryFn: async () => (await searchUsers?.(trimmedUsersQuery)) ?? [],
    enabled: canSearchUsers,
    placeholderData: canSearchUsers ? keepPreviousData : undefined,
    staleTime: 30_000,
  });

  const { pageEntries, recentEntries, userEntries } = React.useMemo<{
    pageEntries: PaletteEntry[];
    recentEntries: PaletteEntry[];
    userEntries: PaletteEntry[];
  }>(() => {
    if (!trimmedQuery) {
      const byHref = new Map(
        items.map(item => [normalizeUrl(item.href), item]),
      );
      const recent = recentHrefs.flatMap(href => {
        const item = byHref.get(normalizeUrl(href));

        return item ? [pageEntry(item)] : [];
      });
      const recentIds = new Set(recent.map(entry => entry.id));

      return {
        pageEntries: items
          .map(pageEntry)
          .filter(entry => !recentIds.has(entry.id))
          .slice(0, MAX_SEARCH_RESULTS - recent.length),
        recentEntries: recent,
        userEntries: [],
      };
    }

    const ranked = rankAdminSearchItems(items, trimmedQuery);
    const userResults = canSearchUsers ? (users ?? []) : [];
    const share = splitResultBudget({
      budget: MAX_SEARCH_RESULTS,
      navCount: ranked.length,
      usersCount: userResults.length,
    });

    return {
      pageEntries: ranked.slice(0, share.nav).map(pageEntry),
      recentEntries: [],
      userEntries: userResults
        .slice(0, share.users)
        .map((user): PaletteEntry => ({
          id: `user-${user.id}`,
          kind: "user",
          user,
        })),
    };
  }, [canSearchUsers, items, recentHrefs, trimmedQuery, users]);

  const entries = [...recentEntries, ...pageEntries, ...userEntries];
  const activePosition = Math.max(0, Math.min(activeIndex, entries.length - 1));
  const activeEntry = entries[activePosition];
  const activeDomId = activeEntry
    ? optionDomId(listId, activeEntry.id)
    : undefined;

  const topPage = pageEntries[0];
  const completion =
    query.length > 0 &&
    topPage?.kind === "page" &&
    topPage.item.title.toLowerCase().startsWith(query.toLowerCase())
      ? topPage.item.title
      : undefined;
  const ghost = completion ? completion.slice(query.length) : "";

  const pattern = searchHighlightPattern(searchHighlightWords(trimmedQuery));
  const showUsersHint =
    hasUserSearch &&
    trimmedQuery.length > 0 &&
    trimmedQuery.length < MIN_USERS_QUERY_LENGTH;
  const isLoadingUsers =
    hasUserSearch &&
    trimmedQuery.length >= MIN_USERS_QUERY_LENGTH &&
    !userEntries.length &&
    (isFetchingUsers || trimmedUsersQuery !== trimmedQuery);
  const hasUsersFailed =
    canSearchUsers && isUsersError && !users && !isLoadingUsers;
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

  const optionProps = (
    entry: PaletteEntry,
  ): React.HTMLAttributes<HTMLDivElement> => ({
    "aria-selected": activeEntry?.id === entry.id,
    id: optionDomId(listId, entry.id),
    onClick: () => select(entry),
    onMouseMove: () => setActiveIndex(entries.indexOf(entry)),
    role: "option",
  });

  const renderPages = (list: PaletteEntry[]) =>
    list.map(
      entry =>
        entry.kind === "page" && (
          <PageRow
            active={activeEntry?.id === entry.id}
            item={entry.item}
            key={entry.id}
            optionProps={optionProps(entry)}
            pattern={pattern}
            query={trimmedQuery}
          />
        ),
    );

  return (
    <div
      className="bg-muted text-popover-foreground ring-border flex flex-col rounded-xl p-1 shadow-xl ring-1"
      data-page-transition="fade"
    >
      <div className="bg-popover ring-border overflow-hidden rounded-lg shadow-xs ring-1">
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
              aria-expanded={entries.length > 0}
              aria-label={t("search.label")}
              autoComplete="off"
              autoFocus
              className="placeholder:text-muted-foreground relative w-full bg-transparent text-lg outline-none sm:text-xl"
              maxLength={100}
              onChange={event => changeQuery(event.target.value)}
              onKeyDown={handleKeyDown}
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

            <div
              aria-label={t("search.label")}
              className="flex flex-col gap-2"
              id={listId}
              role="listbox"
            >
              {recentEntries.length > 0 && (
                <ResultGroup label={t("search.recent")}>
                  {renderPages(recentEntries)}
                </ResultGroup>
              )}

              {pageEntries.length > 0 && (
                <ResultGroup
                  label={
                    trimmedQuery ? t("search.results") : t("search.jump_to")
                  }
                >
                  {renderPages(pageEntries)}
                </ResultGroup>
              )}

              {userEntries.length > 0 && (
                <ResultGroup label={t("nav.users.title")}>
                  {userEntries.map(
                    entry =>
                      entry.kind === "user" && (
                        <UserRow
                          active={activeEntry?.id === entry.id}
                          key={entry.id}
                          optionProps={optionProps(entry)}
                          pattern={pattern}
                          user={entry.user}
                        />
                      ),
                  )}
                </ResultGroup>
              )}
            </div>

            {isLoadingUsers && (
              <div aria-hidden className="flex flex-col gap-1 p-1">
                {SKELETON_ROWS.map(id => (
                  <div className="flex items-center gap-3 p-1" key={id}>
                    <Skeleton className="size-9 shrink-0 rounded-full" />
                    <Skeleton className="h-4 w-full rounded-sm" />
                  </div>
                ))}
              </div>
            )}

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

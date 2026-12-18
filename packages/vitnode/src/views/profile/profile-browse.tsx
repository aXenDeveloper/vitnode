import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  StackIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/tanstack/i18n/locale";
import { getSearchTypeRenderer } from "@/views/search/registry";
import { SearchFeedContent } from "@/views/search/search-feed-content";
import { searchFeedQueryOptions } from "@/views/search/search-feed-query";

import { useProfileContentCount } from "./profile-content-count";

const ALL = "all";

interface NavEntry {
  count: number;
  icon: React.ComponentType<{
    "aria-hidden"?: boolean;
    className?: string;
    weight?: "duotone";
  }>;
  id: string;
  label: string;
}

const TypeNav = ({
  active,
  entries,
  onSelect,
}: {
  active: string;
  entries: NavEntry[];
  onSelect: (id: string) => void;
}) => {
  const t = useTranslations("core.profile.browse");

  return (
    <nav aria-label={t("nav")} className="min-w-0">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {entries.map(entry => {
          const selected = entry.id === active;

          return (
            <li className="shrink-0" key={entry.id}>
              <button
                aria-current={selected ? "page" : undefined}
                className={cn(
                  "focus-visible:ring-ring/50 flex min-h-10 w-full items-center gap-3 rounded-full border px-3 text-sm whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-3 lg:rounded-lg lg:border-0",
                  selected
                    ? "bg-muted text-foreground font-medium"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
                onClick={() => {
                  onSelect(entry.id);
                }}
                type="button"
              >
                <entry.icon
                  aria-hidden
                  className="size-4 shrink-0"
                  weight="duotone"
                />
                <span className="min-w-0 flex-1 truncate text-start">
                  {entry.label}
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {entry.count}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

const TypeNavSkeleton = () => (
  <div aria-busy="true" className="flex gap-2 lg:flex-col lg:gap-1">
    {Array.from({ length: 4 }, (_, index) => (
      <Skeleton
        className="h-10 w-32 rounded-full lg:w-full lg:rounded-lg"
        key={index}
      />
    ))}
  </div>
);

/**
 * Everything a member wrote, one content type at a time: a type list with
 * counts (from the search facets) beside the matching search feed, newest
 * first. Opened from the profile's "Show all content" button.
 */
export const ProfileBrowse = ({
  onExit,
  userId,
}: {
  onExit: () => void;
  userId: number;
}) => {
  const t = useTranslations("core.profile.browse");
  const tProfile = useTranslations("core.profile");
  const tSearch = useTranslations("core.search");
  const locale = useLocale();
  const [active, setActive] = React.useState(ALL);
  const { count: total, facets } = useProfileContentCount(userId);
  const counts = Object.entries(facets.data?.types ?? {}).filter(
    ([, count]) => count > 0,
  );
  const entries: NavEntry[] = [
    {
      count: total,
      icon: StackIcon,
      id: ALL,
      label: t("all"),
    },
    ...counts.map(([type, count]) => {
      const renderer = getSearchTypeRenderer(type);

      return {
        count,
        icon: renderer.icon,
        id: type,
        label: tSearch(renderer.labelKey),
      };
    }),
  ];
  const activeEntry = entries.find(entry => entry.id === active) ?? entries[0];
  const titleId = React.useId();

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24">
        <Button className="self-start" onClick={onExit} variant="ghost">
          <ArrowLeftIcon
            aria-hidden="true"
            className="rtl:-scale-x-100"
            weight="duotone"
          />
          {tProfile("back_to_profile")}
        </Button>
        {facets.isPending ? (
          <TypeNavSkeleton />
        ) : facets.isError ? (
          <div
            className="text-muted-foreground flex flex-col items-start gap-2 text-sm"
            role="alert"
          >
            {t("nav_error")}
            <Button
              isLoading={facets.isFetching}
              onClick={() => void facets.refetch()}
              size="sm"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" weight="duotone" />
              {t("retry")}
            </Button>
          </div>
        ) : (
          <TypeNav active={active} entries={entries} onSelect={setActive} />
        )}
      </div>

      <section
        aria-labelledby={titleId}
        className="flex min-w-0 flex-col gap-4"
      >
        <h2
          className="text-foreground text-lg font-semibold text-balance"
          id={titleId}
        >
          {activeEntry.label}
        </h2>
        <SearchFeedContent
          key={active}
          queryOptions={searchFeedQueryOptions({
            locale,
            params: {
              authorId: String(userId),
              sort: "newest",
              ...(active === ALL ? {} : { types: active }),
            },
          })}
        />
      </section>
    </div>
  );
};

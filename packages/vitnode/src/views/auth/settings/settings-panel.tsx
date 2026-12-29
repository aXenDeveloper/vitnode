import { CaretRightIcon, GearSixIcon } from "@phosphor-icons/react/ssr";
import { Link, useRouter } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import {
  SettingsHighlight,
  SettingsNoResults,
  SettingsSearchContext,
  SettingsSearchInput,
} from "@/components/settings-panel/search";
import {
  Card,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { isShown } from "@/lib/is-shown";
import { usePageRegion } from "@/tanstack/view-transitions/region";

import type { SettingsNavItem } from "./settings-nav";
import type {
  SettingsSearchEntry,
  SettingsSearchGroup,
  SettingsSearchNeed,
} from "./settings-search";

import { SettingsMobileNav } from "./mobile-nav";
import { SettingsNavContent } from "./nav-content";
import { settingsSectionId } from "./settings-group";
import { isSettingsNavItemActive } from "./settings-nav";
import { SETTINGS_NAV_ICONS } from "./settings-nav-icons";
import { searchSettings, SETTINGS_SEARCH_INDEX } from "./settings-search";

/** Scrolls to a section, focuses it and lights its card for a moment. */
const revealSection = (id: string) => {
  const section = document.getElementById(id);
  if (!section) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "start",
  });
  section.focus({ preventScroll: true });
  if (reduce) return;
  section
    .querySelector('[data-slot="settings-card"]')
    ?.animate(
      [
        { boxShadow: "0 0 0 3px var(--ring)" },
        { boxShadow: "0 0 0 3px transparent" },
      ],
      { duration: 1200, easing: "ease-out" },
    );
};

const SettingsSearchResults = ({
  groups,
  onSelect,
  pathname,
}: {
  groups: SettingsSearchGroup[];
  onSelect: () => void;
  pathname: string;
}) => {
  const tNav = useTranslations("core.auth.settings.nav");

  return (
    <div className="flex flex-col gap-4" data-page-transition="fade">
      {groups.map(({ entries, item }) => {
        const Icon = SETTINGS_NAV_ICONS[item.key];
        const titleId = `settings-results-${item.key}`;

        return (
          <Card render={<section aria-labelledby={titleId} />} key={item.key}>
            <CardHeader>
              <CardIcon>
                <Icon aria-hidden weight="duotone" />
              </CardIcon>
              <CardTitle id={titleId} render={<h2 />}>
                <SettingsHighlight text={tNav(item.key)} />
              </CardTitle>
            </CardHeader>
            <CardPanel render={<ul />}>
              {entries.map(entry => (
                <li key={entry.id}>
                  <Link
                    className="hover:bg-muted/50 focus-visible:ring-ring/50 flex items-center gap-4 px-4 py-4 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset sm:px-5"
                    hash={settingsSectionId(entry.section)}
                    onClick={event => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey) {
                        return;
                      }
                      onSelect();
                      if (!isSettingsNavItemActive(item, pathname)) return;
                      // Already on this page: show the section without a new
                      // history entry, once the page is visible again.
                      event.preventDefault();
                      requestAnimationFrame(() => {
                        revealSection(settingsSectionId(entry.section));
                      });
                    }}
                    to={item.href}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-sm leading-snug font-medium">
                        <SettingsHighlight text={entry.title} />
                      </span>
                      {entry.description ? (
                        <span className="text-muted-foreground text-sm leading-relaxed text-pretty">
                          <SettingsHighlight text={entry.description} />
                        </span>
                      ) : null}
                    </span>
                    <CaretRightIcon
                      aria-hidden
                      className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
                    />
                  </Link>
                </li>
              ))}
            </CardPanel>
          </Card>
        );
      })}
    </div>
  );
};

/** Search replaces the current pane without losing its state. */
export const SettingsPanel = ({
  available,
  children,
  extraEntries = [],
  footer,
  header,
  items,
  onSearchFocus,
  pathname,
}: {
  /** Which optional features the search may offer settings of. */
  available: Record<SettingsSearchNeed, boolean>;
  children: React.ReactNode;
  /** Settings known only at runtime, such as notification types. */
  extraEntries?: SettingsSearchEntry[];
  footer?: React.ReactNode;
  header?: React.ReactNode;
  items: readonly SettingsNavItem[];
  /** Called when the visitor reaches for the search, to load `extraEntries`. */
  onSearchFocus?: () => void;
  pathname: string;
}) => {
  const t = useTranslations("core.auth.settings");
  const tNav = useTranslations("core.auth.settings.nav");
  const frameRef = React.useRef<HTMLDivElement>(null);
  const region = usePageRegion();
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const trimmed = query.trim();
  const isSearching = trimmed.length > 0;
  const scrollBeforeSearch = React.useRef(0);
  const changeSearch = (value: string) => {
    if (value.trim()) {
      if (!isSearching) scrollBeforeSearch.current = window.scrollY;
      frameRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    } else if (isSearching) {
      // Restore only on clearing the input. Selecting a result has its own target.
      requestAnimationFrame(() => {
        window.scrollTo({
          top: scrollBeforeSearch.current,
          behavior: "instant",
        });
      });
    }
    setQuery(value);
  };
  const clearSearch = () => {
    setQuery("");
  };

  React.useEffect(
    () =>
      router.subscribe(
        "onRendered",
        ({ hashChanged, pathChanged, toLocation }) => {
          if (toLocation.hash && (pathChanged || hashChanged)) {
            revealSection(toLocation.hash);

            return;
          }
          if (!pathChanged || isShown(document.activeElement)) return;
          frameRef.current?.focus({ preventScroll: true });
        },
      ),
    [router],
  );

  const groups = isSearching
    ? searchSettings({
        entries: [
          ...SETTINGS_SEARCH_INDEX.filter(
            entry => !("needs" in entry) || available[entry.needs],
          ).map(entry => ({
            description: "description" in entry ? t(entry.description) : null,
            id: entry.title,
            page: entry.page,
            section: entry.section,
            title: t(entry.title),
          })),
          ...extraEntries,
        ],
        items,
        labelOf: tNav,
        query: trimmed,
      })
    : [];

  const nav = { isSearching, items, onNavigate: clearSearch, pathname };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-2 md:pt-8">
      {header}

      <div
        className="flex scroll-mt-16 flex-col gap-5 outline-none md:grid md:scroll-mt-20 md:grid-cols-[14rem_minmax(0,1fr)] md:items-start md:gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-6"
        ref={frameRef}
        tabIndex={-1}
      >
        <SettingsSearchContext value={trimmed}>
          <aside
            className="bg-background text-foreground md:bg-card md:text-card-foreground md:ring-border/60 @container sticky top-14 z-10 flex min-w-0 items-center gap-3 max-md:-mx-4 max-md:px-4 max-md:py-2 sm:top-16 md:top-20 md:max-h-[calc(100dvh-6rem)] md:flex-col md:items-stretch md:gap-3 md:rounded-xl md:p-1 md:ring-1"
            data-page-chrome="section-nav"
          >
            <div className="hidden items-center gap-2 px-3 pt-2 text-sm font-semibold md:flex">
              <GearSixIcon
                aria-hidden
                className="text-primary size-4"
                weight="duotone"
              />
              {t("title")}
            </div>
            <SettingsMobileNav {...nav} />
            <search className="min-w-0 flex-1 md:flex-none md:px-2 [&_input]:text-ellipsis max-md:[&_input]:h-11 md:[&_input]:h-9">
              <SettingsSearchInput
                label={t("search.label")}
                onFocus={onSearchFocus}
                onValueChange={changeSearch}
                value={query}
              />
            </search>
            <div className="bg-card text-card-foreground ring-border dark:bg-popover dark:text-popover-foreground hidden min-h-0 overflow-y-auto rounded-lg p-2 ring-1 md:block">
              <SettingsNavContent {...nav} />
            </div>
          </aside>

          <div className="w-full min-w-0" {...region}>
            {/* Preserve unsaved edits while search results cover the current page. */}
            <div className="flex min-w-0 flex-col gap-5" hidden={isSearching}>
              {children}
            </div>
            {isSearching &&
              (groups.length > 0 ? (
                <SettingsSearchResults
                  groups={groups}
                  onSelect={clearSearch}
                  pathname={pathname}
                />
              ) : (
                <div className="h-80">
                  <SettingsNoResults
                    description={t("search.no_results.desc")}
                    title={t("search.no_results.title", { query: trimmed })}
                  />
                </div>
              ))}
          </div>
        </SettingsSearchContext>
      </div>

      {footer}
    </div>
  );
};

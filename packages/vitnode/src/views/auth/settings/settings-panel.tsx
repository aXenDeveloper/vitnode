import { CaretRightIcon } from "@phosphor-icons/react/ssr";
import { Link, useRouter } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import {
  SettingsHighlight,
  SettingsNoResults,
  SettingsSearchContext,
  SettingsSearchInput,
} from "@/components/settings-panel/search";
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
import { useVisibleSettingsPage } from "./use-visible-settings-page";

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
    <div className="flex flex-col gap-8" data-page-transition="fade">
      {groups.map(({ entries, item }) => {
        const Icon = SETTINGS_NAV_ICONS[item.key];
        const titleId = `settings-results-${item.key}`;

        return (
          <section
            aria-labelledby={titleId}
            className="flex flex-col gap-3"
            key={item.key}
          >
            <h2
              className="flex items-center gap-2.5 text-lg font-semibold"
              id={titleId}
            >
              <span className="bg-muted flex size-8 items-center justify-center rounded-md">
                <Icon aria-hidden className="size-4" weight="duotone" />
              </span>
              <span>
                <SettingsHighlight text={tNav(item.key)} />
              </span>
            </h2>
            <ul className="bg-card flex flex-col divide-y overflow-hidden rounded-xl border shadow-xs">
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
            </ul>
          </section>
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
  children: (target?: string) => React.ReactNode;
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

  const { pagesRef, scrollToPage, target, visiblePath } =
    useVisibleSettingsPage(pathname, isSearching);

  const nav = {
    isSearching,
    items,
    onNavigate: (item: SettingsNavItem) => {
      clearSearch();
      scrollToPage(item.href);
    },
    pathname: visiblePath,
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 pt-4 md:pt-8">
      {header}

      <div
        className="flex scroll-mt-16 flex-col gap-5 outline-none md:grid md:scroll-mt-20 md:grid-cols-[14rem_minmax(0,1fr)] md:items-start md:gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12"
        ref={frameRef}
        tabIndex={-1}
      >
        <SettingsSearchContext value={trimmed}>
          <aside
            className="bg-background text-foreground @container sticky top-14 z-10 flex min-w-0 items-center gap-3 max-md:-mx-4 max-md:px-4 max-md:py-2 sm:top-16 md:top-20 md:max-h-[calc(100dvh-6rem)] md:flex-col md:items-stretch md:gap-4"
            data-page-chrome="section-nav"
          >
            <div className="hidden px-2 text-base font-semibold md:block">
              {t("title")}
            </div>
            <SettingsMobileNav {...nav} />
            <search className="min-w-0 flex-1 md:flex-none [&_input]:text-ellipsis max-md:[&_input]:h-11">
              <SettingsSearchInput
                label={t("search.label")}
                onFocus={onSearchFocus}
                onValueChange={changeSearch}
                value={query}
              />
            </search>
            <div className="hidden min-h-0 overflow-y-auto md:block">
              <SettingsNavContent {...nav} />
            </div>
          </aside>

          <div className="mx-auto w-full max-w-3xl min-w-0" {...region}>
            {/* Hidden, not unmounted: the page keeps its state while searching. */}
            <div
              className="flex flex-col gap-8"
              hidden={isSearching}
              ref={pagesRef}
            >
              {children(target)}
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

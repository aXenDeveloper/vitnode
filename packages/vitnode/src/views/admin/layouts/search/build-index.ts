import type { StaffPermissionSet } from "@vitnode/api/lib/permission-staff";

import type {
  AdminNavGroupDeclaration,
  AdminNavTranslator,
} from "../sidebar/nav/nav-model";
import type { AdminSearchNavItem } from "./flatten-nav";

import { normalizeUrl } from "../normalize-url";
import { resolveAdminNav } from "../sidebar/nav/nav-model";
import { buildSearchText, flattenAdminNav } from "./flatten-nav";
import {
  ADMIN_SEARCH_PAGE_SLUGS,
  adminSearchOnlyItems,
  adminSearchPageDetails,
} from "./search-only-pages";

export interface AdminSearchLocaleTranslator {
  locale: string;
  t: AdminNavTranslator;
}

/** One language's rows: the sidebar's screens, then the search-only ones. */
const localeItems = ({
  declarations,
  permissions,
  t,
}: {
  declarations: AdminNavGroupDeclaration[];
  permissions: StaffPermissionSet;
  t: AdminNavTranslator;
}): AdminSearchNavItem[] => {
  const namespaces = new Map(
    declarations.flatMap(group =>
      group.items.flatMap(item =>
        (item.items ?? []).flatMap(sub =>
          sub.searchNamespace ? [[sub.href, sub.searchNamespace] as const] : [],
        ),
      ),
    ),
  );
  return [
    ...flattenAdminNav(resolveAdminNav({ declarations, permissions, t })).map(
      item => {
        const details = adminSearchPageDetails(
          t,
          ADMIN_SEARCH_PAGE_SLUGS[normalizeUrl(item.href)],
          namespaces.get(item.href),
        );

        return {
          ...item,
          ...details,
          descriptionText: details.description?.toLowerCase(),
        };
      },
    ),
    ...adminSearchOnlyItems({ permissions, t }),
  ];
};

const join = (...parts: (string | undefined)[]): string | undefined => {
  const text = buildSearchText(parts);

  return text || undefined;
};

/**
 * The palette's whole index: every screen this admin may open, displayed in the
 * active language and findable in every installed one.
 *
 * The first translator is the active language and decides what each row shows;
 * the rest only add text to match against. A row exists only if the active
 * language resolved it, so another language can never surface a screen the
 * permission filter dropped - every language runs the same filter.
 */
export const buildAdminSearchIndex = ({
  declarations,
  permissions,
  translators,
}: {
  declarations: AdminNavGroupDeclaration[];
  permissions: StaffPermissionSet;
  translators: AdminSearchLocaleTranslator[];
}): AdminSearchNavItem[] => {
  const [active, ...others] = translators;
  if (!active) return [];

  const items = localeItems({ declarations, permissions, t: active.t });
  if (!others.length) return items;

  const byHref = new Map(
    items.map(item => [
      normalizeUrl(item.href),
      { ...item, altTitles: [] as { locale: string; title: string }[] },
    ]),
  );

  for (const other of others) {
    for (const alt of localeItems({ declarations, permissions, t: other.t })) {
      const row = byHref.get(normalizeUrl(alt.href));
      if (!row) continue;

      if (alt.title !== row.title) {
        row.altTitles.push({ locale: other.locale, title: alt.title });
      }
      row.titleText = join(row.titleText ?? row.title, alt.title);
      row.searchText =
        join(row.searchText, alt.title, alt.parentTitle, alt.groupTitle) ?? "";
      row.keywordText = join(row.keywordText, alt.keywordText);
      row.descriptionText = join(row.descriptionText, alt.descriptionText);
    }
  }

  return [...byHref.values()];
};

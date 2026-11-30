import { useQueries, useQueryClient } from "@tanstack/react-query";
import React from "react";
import {
  type AbstractIntlMessages,
  createTranslator,
  useTranslations,
} from "use-intl";

import type { AdminSearchLocaleTranslator } from "@/views/admin/layouts/search/build-index";
import type { AdminSearchNavItem } from "@/views/admin/layouts/search/flatten-nav";
import type {
  AdminNavDashboardWidgets,
  AdminNavGroupDeclaration,
  AdminNavTranslator,
  NavAdminParent,
} from "@/views/admin/layouts/sidebar/nav/nav-model";

import { buildAdminSearchIndex } from "@/views/admin/layouts/search/build-index";
import {
  adminNavDeclarations,
  resolveAdminNav,
} from "@/views/admin/layouts/sidebar/nav/nav-model";

import { useLocale } from "../i18n/locale";
import { intlQueryOptions } from "../i18n/query";
import { getIntlRuntime } from "../i18n/runtime";
import { adminShellNamespaces } from "./intl";
import { useAdminPermissions } from "./permissions";

interface AdminNavValue {
  declarations: AdminNavGroupDeclaration[];
  namespaces: string[];
  nav: NavAdminParent[];
  permissions: ReturnType<typeof useAdminPermissions>;
  searchItems: AdminSearchNavItem[];
  t: AdminNavTranslator;
}

const AdminNavContext = React.createContext<AdminNavValue | null>(null);

const NO_DASHBOARD_WIDGETS: AdminNavDashboardWidgets[] = [];

const AdminDashboardWidgetsContext =
  React.createContext<AdminNavDashboardWidgets[]>(NO_DASHBOARD_WIDGETS);

const NO_NAMESPACES: readonly string[] = [];

const CORE_ONLY_DECLARATIONS: AdminNavGroupDeclaration[] = adminNavDeclarations(
  { plugins: [] },
);

export const AdminNavProvider = ({
  children,
  dashboardWidgets = NO_DASHBOARD_WIDGETS,
  declarations = CORE_ONLY_DECLARATIONS,
  namespaces = NO_NAMESPACES,
}: {
  children: React.ReactNode;
  /** The plugins' dashboard widgets from the app's `admin-nav.gen.ts`, for the dashboard screen. */
  dashboardWidgets?: AdminNavDashboardWidgets[];
  declarations?: AdminNavGroupDeclaration[];
  /** The shell's message namespaces, loaded again per language for the palette. */
  namespaces?: readonly string[];
}) => {
  const permissions = useAdminPermissions();

  const t = useTranslations() as unknown as AdminNavTranslator;

  const value = React.useMemo<AdminNavValue>(() => {
    const nav = resolveAdminNav({ declarations, permissions, t });

    return {
      declarations,
      nav,
      namespaces: adminShellNamespaces(namespaces),
      permissions,
      searchItems: buildAdminSearchIndex({
        declarations,
        permissions,
        translators: [{ locale: "", t }],
      }),
      t,
    };
  }, [declarations, namespaces, permissions, t]);

  return (
    <AdminNavContext value={value}>
      <AdminDashboardWidgetsContext value={dashboardWidgets}>
        {children}
      </AdminDashboardWidgetsContext>
    </AdminNavContext>
  );
};

/**
 * The plugins' dashboard widgets the AdminCP shell was given - each plugin's
 * `adminNav.admin.dashboard.widgets`, collected into the app's
 * `admin-nav.gen.ts`. Empty outside the shell.
 */
export const useAdminDashboardPluginWidgets = (): AdminNavDashboardWidgets[] =>
  React.use(AdminDashboardWidgetsContext);

const useAdminNavValue = (): AdminNavValue => {
  const value = React.use(AdminNavContext);

  if (value === null) {
    throw new Error(
      "useAdminNav must be rendered inside <AdminNavProvider>. The AdminCP shell mounts one.",
    );
  }

  return value;
};

export const useAdminNav = (): NavAdminParent[] => useAdminNavValue().nav;

export const useAdminSearchNavItems = (): AdminSearchNavItem[] =>
  useAdminNavValue().searchItems;

const silentTranslator = (
  locale: string,
  messages: AbstractIntlMessages,
): AdminNavTranslator =>
  createTranslator({
    getMessageFallback: () => "",
    locale,
    messages,
    onError: () => undefined,
  }) as unknown as AdminNavTranslator;

const messagesOf = (
  results: { data?: { messages: AbstractIntlMessages } }[],
): (AbstractIntlMessages | undefined)[] =>
  results.map(result => result.data?.messages);

/**
 * The palette's index, findable in every installed language.
 *
 * The active language comes with the shell. The others are loaded only when
 * `prepare` runs - on hover, focus or the shortcut, before the palette opens -
 * through the same message queries a language switch uses, so they are cached
 * like any other strings. Until they arrive, or if one fails, the index simply
 * matches the active language alone.
 */
export const useAdminSearchIndex = (): {
  items: AdminSearchNavItem[];
  prepare: () => Promise<void>;
} => {
  const { declarations, namespaces, permissions, searchItems, t } =
    useAdminNavValue();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const otherLocales = getIntlRuntime().localeRouting.locales.filter(
    code => code !== locale,
  );
  const messageQueries = otherLocales.map(code =>
    intlQueryOptions({ locale: code, namespaces }),
  );
  // Disabled: they only read what `prepare` puts in the cache.
  const queries = messageQueries.map(query => ({ ...query, enabled: false }));
  // `combine` output is structurally shared, so `loaded` keeps its identity
  // until a language's messages actually arrive.
  const loaded = useQueries({ combine: messagesOf, queries });

  const items = React.useMemo(() => {
    const others: AdminSearchLocaleTranslator[] = [];

    loaded.forEach((messages, index) => {
      const code = otherLocales[index];
      if (messages && code) {
        others.push({ locale: code, t: silentTranslator(code, messages) });
      }
    });

    if (!others.length) return searchItems;

    return buildAdminSearchIndex({
      declarations,
      permissions,
      translators: [{ locale, t }, ...others],
    });
    // `otherLocales` is derived from `locale` and the static config.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [declarations, permissions, searchItems, t, locale, loaded]);

  const prepare = async () => {
    await Promise.allSettled(
      messageQueries.map(async query =>
        queryClient.query({ ...query, staleTime: "static" }),
      ),
    );
  };

  return { items, prepare };
};

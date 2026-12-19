import type { QueryClient } from "@tanstack/react-query";
import type { AbstractIntlMessages } from "use-intl";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { createTranslator, useTranslations } from "use-intl";

import type { HeaderVariant } from "@/views/layouts/theme/header/header-content";
import type {
  HeaderNavTranslate,
  MobileNavBarItem,
} from "@/views/layouts/theme/header/header-nav";

import { useLogo } from "@/components/logo-context";
import {
  navigationMessageNamespace,
  navigationMessageNamespaces,
} from "@/lib/navigation";
import { fitNamespaceList } from "@/routing/namespaces";
import { loadUserBlockIds } from "@/views/blocks/blocks-query";
import { HeaderLayoutContent } from "@/views/layouts/theme/header/header-content";
import { isHeaderNavAction } from "@/views/layouts/theme/header/header-nav";
import { MobileNavBar } from "@/views/layouts/theme/header/mobile-nav/mobile-nav-bar";
import { navigationOutsideBottomBar } from "@/views/layouts/theme/header/mobile-nav/mobile-nav-model";
import { NavActionHeaderButton } from "@/views/layouts/theme/header/nav-action";
import { getVitNodeConfig } from "@/vitnode.config";

import {
  DEFERRED_MIDDLEWARE_CONFIG,
  middlewareConfigQueryOptions,
} from "../auth/middleware-config";
import { loadSession } from "../auth/session-query";
import { loadCommentSort } from "../comments/sort-ssr";
import { useLocale } from "../i18n/locale";
import { GLOBAL_NAMESPACE, intlQueryOptions } from "../i18n/query";
import { redirectPendingTerms } from "../legal/terms-gate";
import { redirectSuspendedSession } from "../moderation/suspension-gate";
import { isPrerenderRequest, isSharedRenderRequest } from "../prerender";
import { HeaderSearch } from "../search/header-search";
import { SearchFirstSourceContext, searchNavItem } from "../search/nav-item";
import {
  useDeferredSiteNavigation,
  useSiteNavigationSnapshot,
} from "../site-navigation/hooks";
import {
  findRegisteredNavItem,
  navItemMessageKeys,
  registeredHeaderActions,
} from "../site-navigation/items";
import { siteNavigationModel } from "../site-navigation/resolve";
import { loadSiteAnnouncements } from "../announcements/load";
import { loadSiteStatusGate } from "../site-status/load";
import { MobileUserMenu } from "./mobile-user-menu";

const NO_MESSAGES: AbstractIntlMessages = {};

// The loader and header share the configured keys. Published menus and
// translated messages still come from the request's own queries.
const namespacesByConfig = new WeakMap<
  ReturnType<typeof getVitNodeConfig>,
  string[]
>();

/** One request for the configured menus and plugin labels in this locale. */
export const navigationIntlQueryOptions = (locale: string) => {
  const config = getVitNodeConfig();
  let namespaces = namespacesByConfig.get(config);
  if (!namespaces) {
    namespaces = fitNamespaceList([
      ...navigationMessageNamespaces(config.navigation),
      ...navItemMessageKeys(config.plugins).flatMap(
        key => navigationMessageNamespace(key) ?? [],
      ),
    ]);
    if (!namespaces.length) namespaces.push(GLOBAL_NAMESPACE);
    namespacesByConfig.set(config, namespaces);
  }
  return intlQueryOptions({ locale, namespaces });
};

/** The actions the bottom bar shows, to hide their header copies on phones. */
const barActionsOf = (bottomBar: readonly MobileNavBarItem[]) =>
  new Set(
    bottomBar.flatMap(item => (isHeaderNavAction(item) ? [item.action] : [])),
  );

/** The header's plugin actions, each hidden on phones while it is in the bottom bar. */
const HeaderActions = ({
  inBar,
  translate,
}: {
  inBar: ReturnType<typeof barActionsOf>;
  translate: HeaderNavTranslate;
}) => {
  const { plugins } = getVitNodeConfig();

  return registeredHeaderActions(plugins).map(({ item, key }) => (
    <NavActionHeaderButton
      className={inBar.has(item.action) ? "max-sm:hidden" : undefined}
      item={{
        action: item.action,
        icon: item.icon,
        id: item.id,
        label: translate(item.title) ?? item.title,
      }}
      key={key}
    />
  ));
};

/** Translates configured menu keys from `messages`; `undefined` for a missing key. */
export const headerNavTranslator = (
  locale: string,
  messages: AbstractIntlMessages,
): HeaderNavTranslate => {
  const translators = new Map<string, ReturnType<typeof createTranslator>>();

  return key => {
    const namespace = navigationMessageNamespace(key);
    if (namespace === null) return undefined;

    const translator =
      translators.get(namespace) ??
      createTranslator({ locale, messages, namespace });
    translators.set(namespace, translator);
    const name = key.slice(namespace.length + 1);

    return translator.has(name) ? translator(name) : undefined;
  };
};

/**
 * The site header: logo, the site's menus, search, the plugins' header actions
 * (`navigation.headerActions` in `buildPlugin`, core's first) and the mobile
 * bottom bar. The menus are the ones published in AdminCP → System →
 * Navigation when there are any, otherwise the configured `navigation`. A
 * prerendered page renders the configured menus and switches to the published
 * ones after hydration. Most apps render `MainHeader`, which adds the user menu.
 */
export const Header = ({
  firstSearchSourceId,
  leading,
  user,
  variant,
}: {
  /** The search source whose results the dialog lists first. */
  firstSearchSourceId?: string;
  /** Rendered before the logo, e.g. a sidebar toggle. */
  leading?: React.ReactNode;
  /** The signed-in user's menu slot. */
  user?: React.ReactNode;
  variant?: HeaderVariant;
}) => {
  const logo = useLogo();
  const locale = useLocale();
  const t = useTranslations("core.global");
  const { i18n, navigation: config, plugins } = getVitNodeConfig();
  const snapshot = useSiteNavigationSnapshot();
  const { data } = useQuery({
    ...navigationIntlQueryOptions(locale),
    placeholderData: keepPreviousData,
  });
  const messages = data?.messages ?? NO_MESSAGES;
  const translate = React.useMemo(
    () => headerNavTranslator(locale, messages),
    [locale, messages],
  );
  const resolved = React.useMemo(
    () =>
      siteNavigationModel({
        config,
        items: {
          find: ref => findRegisteredNavItem(plugins, ref)?.item,
          translate,
        },
        language: { defaultLocale: i18n.defaultLocale, locale },
        navigation: snapshot?.navigation,
        translate,
      }),
    [
      config,
      i18n.defaultLocale,
      locale,
      plugins,
      snapshot?.navigation,
      translate,
    ],
  );
  const { bottomBar, header: navigation } = useDeferredSiteNavigation(resolved);
  const inBar = barActionsOf(bottomBar);
  const menuNavigation = React.useMemo(
    () => navigationOutsideBottomBar(navigation, bottomBar),
    [bottomBar, navigation],
  );

  return (
    // The bottom bar's search drawer lists the same source first.
    <SearchFirstSourceContext value={firstSearchSourceId}>
      <HeaderLayoutContent
        actions={<HeaderActions inBar={inBar} translate={translate} />}
        leading={leading}
        logo={logo}
        mobileUser={
          <MobileUserMenu
            hasNavigation={bottomBar.length === 0}
            navigation={navigation}
          />
        }
        moreNavigationLabel={t("more_navigation")}
        navigation={navigation}
        search={
          // The bar's Search tab opens the same search on phones.
          <div
            className={cn(
              "contents",
              inBar.has(searchNavItem.action) && "max-sm:hidden",
            )}
          >
            <HeaderSearch firstSourceId={firstSearchSourceId} />
          </div>
        }
        user={user}
        variant={variant}
      />
      <MobileNavBar items={bottomBar} menuNavigation={menuNavigation} />
    </SearchFirstSourceContext>
  );
};

const loadNavigationMessages = async ({
  locale,
  queryClient,
}: {
  locale: string;
  queryClient: QueryClient;
}): Promise<void> => {
  await queryClient.query({
    ...navigationIntlQueryOptions(locale),
    staleTime: "static",
  });
};

/**
 * The main layout route's loader: warms the header's navigation messages, the
 * deployment configuration, the session and the reader's saved comment sort so
 * the shell renders without waterfalls. During a shared (prerendered or
 * page-cached) render it loads only the navigation messages: it skips the
 * session and the comment sort and puts a deferred placeholder
 * in place of the deployment configuration. Pass `location` to send a
 * suspended session to the home page from any other page; `MainHeader` does
 * the same for prerendered pages, in the browser. With `location` it also
 * loads the site status and answers `503` when the visitor gets the offline
 * page (see `SiteOfflineGate`).
 *
 * @throws A router redirect to `/` for a suspended session given `location`.
 *
 * @example
 * ```ts
 * // src/routes/_main.tsx
 * export const Route = createFileRoute("/_main")({
 *   loader: async ({ context, location }) =>
 *     await loadMainShell(context, { location }),
 *   component: MainLayout,
 * });
 * ```
 */
export const loadMainShell = async (
  context: { locale: string; queryClient: QueryClient },
  {
    isPrerendering = isSharedRenderRequest,
    location,
  }: {
    isPrerendering?: () => boolean;
    /**
     * The route's location. With it, a suspended session is redirected to the
     * home page from anywhere else, and a member with outstanding Terms or a
     * required two-factor setup to that screen.
     */
    location?: { hash?: string; pathname: string; searchStr?: string };
  } = {},
): Promise<void> => {
  if (isPrerendering()) {
    context.queryClient.setQueryData(
      middlewareConfigQueryOptions().queryKey,
      DEFERRED_MIDDLEWARE_CONFIG,
    );
    await Promise.all([
      loadNavigationMessages(context),
      isPrerenderRequest() || !location
        ? undefined
        : loadSiteStatusGate(context, location.pathname),
      // A guest's notices: what every visitor of this shared page may see.
      location ? loadSiteAnnouncements(context, location.pathname) : undefined,
    ]);

    return;
  }

  loadCommentSort(context.queryClient);
  await Promise.all([
    loadNavigationMessages(context),
    context.queryClient.query({
      ...middlewareConfigQueryOptions(),
      staleTime: "static",
    }),
    loadSession(context.queryClient),
  ]);
  // With the session known: who the member ignores or blocks, so their
  // content renders collapsed and labelled in the HTML.
  await loadUserBlockIds(context.queryClient);
  if (location) {
    redirectSuspendedSession(context.queryClient, location.pathname);
    redirectPendingTerms(context.queryClient, location);
    await Promise.all([
      loadSiteStatusGate(context, location.pathname),
      loadSiteAnnouncements(context, location.pathname),
    ]);
  }
};

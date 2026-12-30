import type { AbstractIntlMessages } from "use-intl";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import React from "react";

import type { NavItemAction } from "@/lib/nav-items";
import type {
  HeaderNavItem,
  HeaderNavTranslate,
  MobileNavBarItem,
} from "@/views/layouts/theme/header/header-nav";

import { isHeaderNavAction } from "@/views/layouts/theme/header/header-nav";
import { MobileNavBar } from "@/views/layouts/theme/header/mobile-nav/mobile-nav-bar";
import { navigationOutsideBottomBar } from "@/views/layouts/theme/header/mobile-nav/mobile-nav-model";
import { getVitNodeConfig } from "@/vitnode.config";

import { useLocale } from "../i18n/locale";
import { TermsGate } from "../legal/terms-gate-client";
import { SuspensionGate } from "../moderation/suspension-gate";
import { SearchFirstSourceContext } from "../search/nav-item";
import {
  useDeferredSiteNavigation,
  useSiteNavigationSnapshot,
} from "../site-navigation/hooks";
import { findRegisteredNavItem } from "../site-navigation/items";
import { siteNavigationModel } from "../site-navigation/resolve";
import {
  headerNavTranslator,
  navigationIntlQueryOptions,
} from "./navigation-messages";
import { PluginOverlays } from "./plugin-overlays";

const NO_MESSAGES: AbstractIntlMessages = {};

/** What every part of the site's chrome reads, resolved once per layout. */
export interface MainShellModel {
  /** The phone bottom bar's tabs. Empty when the site has none. */
  bottomBar: MobileNavBarItem[];
  /** Plugin actions the bottom bar shows, so their header copies hide on phones. */
  inBar: ReadonlySet<NavItemAction>;
  /** The header menus that are not already tabs of the bottom bar. */
  menuNavigation: HeaderNavItem[];
  /** The site's menus: published in AdminCP when there are any, otherwise configured. */
  navigation: HeaderNavItem[];
  translate: HeaderNavTranslate;
}

const MainShellContext = React.createContext<MainShellModel | null>(null);

const barActionsOf = (bottomBar: readonly MobileNavBarItem[]) =>
  new Set(
    bottomBar.flatMap(item => (isHeaderNavAction(item) ? [item.action] : [])),
  );

const useMainShellModel = (): MainShellModel => {
  const locale = useLocale();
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

  return React.useMemo(
    () => ({
      bottomBar,
      inBar: barActionsOf(bottomBar),
      menuNavigation: navigationOutsideBottomBar(navigation, bottomBar),
      navigation,
      translate,
    }),
    [bottomBar, navigation, translate],
  );
};

/**
 * The shell's model, or `null` outside a `MainShell`.
 */
export const useOptionalMainShell = (): MainShellModel | null =>
  React.use(MainShellContext);

/**
 * The shell's model for a site part.
 *
 * @throws When rendered outside a `MainShell`.
 */
export const useMainShell = (): MainShellModel => {
  const shell = React.use(MainShellContext);
  if (!shell) {
    throw new Error(
      "[VitNode] Site layout parts (SiteLogo, SiteNav, SiteSearch, SiteActions, SiteUserBar) must be rendered inside <MainShell> - wrap the main layout in it.",
    );
  }

  return shell;
};

/**
 * What every public layout renders once beside its header: the phone bottom
 * bar, the suspension dialog, the redirect to outstanding Terms or a required
 * two-factor setup, and the plugins' layout overlays. `ThemeLayoutContent` renders it inside a
 * `MainShell`; a frame of your own renders it inside its `DrawerIndent`, where
 * the bottom bar's drawers can indent the page.
 */
export const MainShellChrome = ({
  gates = true,
}: {
  /** `false` renders the bottom bar only. */
  gates?: boolean;
}) => {
  const { bottomBar, menuNavigation } = useMainShell();

  return (
    <>
      <MobileNavBar items={bottomBar} menuNavigation={menuNavigation} />
      {gates ? (
        <>
          <SuspensionGate />
          <TermsGate />
          <PluginOverlays />
        </>
      ) : null}
    </>
  );
};

/**
 * The public site's chrome, shared by every part of its layout. Resolves the
 * site's menus once - published in AdminCP → System → Navigation when there
 * are any, otherwise the configured `navigation` - for every part below it.
 * `ThemeLayoutContent` inside it adds `MainShellChrome`: the phone bottom bar
 * and the suspension and Terms gates.
 *
 * Wrap the main layout in it and place the parts - `SiteLogo`, `SiteNav`,
 * `SiteSearch`, `SiteActions`, `SiteUserBar` - wherever the design wants
 * them: a top bar, two rows, a sidebar. Pair it with `loadMainShell` in the
 * route's loader.
 *
 * @example
 * ```tsx
 * // src/routes/_main.tsx
 * const MainLayout = () => (
 *   <MainShell>
 *     <ThemeLayoutContent header={<SiteHeader />}>
 *       <Outlet />
 *     </ThemeLayoutContent>
 *   </MainShell>
 * );
 * ```
 */
export const MainShell = ({
  children,
  firstSearchSourceId,
}: {
  children: React.ReactNode;
  /** The search source whose results `SiteSearch` and the bottom bar list first. */
  firstSearchSourceId?: string;
}) => {
  const model = useMainShellModel();

  return (
    <MainShellContext value={model}>
      <SearchFirstSourceContext value={firstSearchSourceId}>
        {children}
      </SearchFirstSourceContext>
    </MainShellContext>
  );
};

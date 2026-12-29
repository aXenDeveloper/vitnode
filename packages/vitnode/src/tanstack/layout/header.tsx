import type { QueryClient } from "@tanstack/react-query";

import { useTranslations } from "use-intl";

import type { HeaderVariant } from "@/views/layouts/theme/header/header-content";

import { useLogo } from "@/components/logo-context";
import { loadUserBlockIds } from "@/views/blocks/blocks-query";
import { HeaderLayoutContent } from "@/views/layouts/theme/header/header-content";

import { loadSiteAnnouncements } from "../announcements/load";
import {
  DEFERRED_MIDDLEWARE_CONFIG,
  middlewareConfigQueryOptions,
} from "../auth/middleware-config";
import { loadSession } from "../auth/session-query";
import { loadCommentSort } from "../comments/sort-ssr";
import { redirectPendingTerms } from "../legal/terms-gate";
import { redirectSuspendedSession } from "../moderation/suspension-gate";
import { isPrerenderRequest, isSharedRenderRequest } from "../prerender";
import { prepareHeaderSearch } from "../search/header-search-messages";
import { SearchFirstSourceContext } from "../search/nav-item";
import { loadSiteStatusGate } from "../site-status/load";
import {
  MainShell,
  MainShellChrome,
  useMainShell,
  useOptionalMainShell,
} from "./main-shell";
import { MobileUserMenu } from "./mobile-user-menu";
import { navigationIntlQueryOptions } from "./navigation-messages";
import { SiteActions, SiteSearch } from "./site-parts";

export {
  headerNavTranslator,
  navigationIntlQueryOptions,
} from "./navigation-messages";

export interface HeaderProps {
  /** The search source whose results the dialog lists first. */
  firstSearchSourceId?: string;
  /** Rendered before the logo, e.g. a sidebar toggle. */
  leading?: React.ReactNode;
  /** The signed-in user's menu slot. */
  user?: React.ReactNode;
  variant?: HeaderVariant;
}

/** The default top bar, built from the shell's parts. */
const HeaderBar = ({
  firstSearchSourceId,
  leading,
  user,
  variant,
}: HeaderProps) => {
  const logo = useLogo();
  const t = useTranslations("core.global");
  const { bottomBar, navigation } = useMainShell();
  const search = <SiteSearch />;

  return (
    <HeaderLayoutContent
      actions={<SiteActions />}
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
        firstSearchSourceId === undefined ? (
          search
        ) : (
          <SearchFirstSourceContext value={firstSearchSourceId}>
            {search}
          </SearchFirstSourceContext>
        )
      }
      user={user}
      variant={variant}
    />
  );
};

/**
 * The site header: logo, the site's menus, search, the plugins' header actions
 * (`navigation.headerActions` in `buildPlugin`, core's first) and, outside a
 * `MainShell`, the mobile bottom bar. The menus are the ones published in
 * AdminCP → System → Navigation when there are any, otherwise the configured
 * `navigation`. Most apps render `MainHeader`, which adds the user menu; to
 * arrange the parts differently, wrap the layout in `MainShell` and place
 * `SiteLogo`, `SiteNav`, `SiteSearch`, `SiteActions` and `SiteUserBar`
 * yourself.
 */
export const Header = (props: HeaderProps) => {
  if (useOptionalMainShell()) return <HeaderBar {...props} />;

  return (
    <MainShell firstSearchSourceId={props.firstSearchSourceId}>
      <HeaderBar {...props} />
      <MainShellChrome gates={false} />
    </MainShell>
  );
};

const loadHeaderMessages = async ({
  locale,
  queryClient,
}: {
  locale: string;
  queryClient: QueryClient;
}): Promise<void> => {
  await Promise.all([
    queryClient.query({
      ...navigationIntlQueryOptions(locale),
      staleTime: "static",
    }),
    // Hydrate labels without importing the dialog or requesting suggestions.
    typeof window === "undefined"
      ? prepareHeaderSearch({ locale, queryClient })
      : undefined,
  ]);
};

/**
 * The main layout route's loader warms navigation messages and, on the
 * server, search labels. Shared renders (prerendered or page-cached) skip
 * the visitor's session and comment sort and use a deferred placeholder
 * for the deployment configuration. Pass `location` to send a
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
      loadHeaderMessages(context),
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
    loadHeaderMessages(context),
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

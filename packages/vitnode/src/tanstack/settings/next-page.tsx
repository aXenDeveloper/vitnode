import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import {
  useQueryClient,
  useQueryErrorResetBoundary,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CatchBoundary } from "@tanstack/react-router";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { PluginRoutePageModule, PluginRouteTranslator } from "@/routing";
import type { SettingsNavKey } from "@/views/auth/settings/settings-nav";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { SETTINGS_NAV_ICONS } from "@/views/auth/settings/settings-nav-icons";
import { SettingsPageHeading } from "@/views/auth/settings/settings-page-heading";

import type { AuthenticatedRouteLoadContext } from "../plugin-routes";

import { ensureAuthState } from "../auth/session-query";

// Use the same module and loader as a direct visit, including feature checks
// and parallel query warming. Inline table filters belong to this panel only.
const inlinePage = <Data extends object, Search extends object>(
  loadModule: () => Promise<
    PluginRoutePageModule<Data, Search, AuthenticatedRouteLoadContext>
  >,
  initialSearch: Search,
) =>
  React.lazy(async () => {
    const { default: Page, route } = await loadModule();
    const load = route?.load;
    if (!load) throw new Error("Missing settings loader");

    const InlinePage = ({
      page,
      userId,
    }: {
      page: SettingsNavKey;
      userId: number;
    }) => {
      const queryClient = useQueryClient();
      const locale = useLocale();
      const t = useTranslations();
      const [search, setSearch] = React.useState(initialSearch);
      const { data } = useSuspenseQuery({
        queryKey: ["vitnode", "settings-page", userId, locale, page],
        queryFn: async () => {
          const auth = await ensureAuthState(queryClient);
          if (!auth.isAuthenticated || auth.user.id !== userId)
            throw new Error("Session changed");
          return await load({
            context: { auth, locale, queryClient },
            params: {},
            search: initialSearch,
            t: t as PluginRouteTranslator,
          });
        },
        gcTime: 0,
        staleTime: "static",
        retry: false,
      });
      return (
        <Page
          loaderData={data}
          navigate={async options => {
            setSearch(options.search);
            return Promise.resolve();
          }}
          params={{}}
          search={search}
        />
      );
    };
    return { default: InlinePage };
  });

const pages = {
  overview: inlinePage(async () => import("@/pages/settings/index"), {}),
  devices: inlinePage(async () => import("@/pages/settings/devices"), {}),
  memberships: inlinePage(
    async () => import("@/pages/settings/memberships"),
    {},
  ),
  security: inlinePage(async () => import("@/pages/settings/security"), {}),
  sso: inlinePage(async () => import("@/pages/settings/sso"), {}),
  notifications: inlinePage(
    async () => import("@/pages/settings/notifications"),
    {},
  ),
  ai: inlinePage(async () => import("@/pages/settings/ai"), {}),
  standing: inlinePage(async () => import("@/pages/settings/standing"), {}),
  privacy: inlinePage(async () => import("@/pages/settings/privacy"), {}),
} satisfies Record<
  SettingsNavKey,
  React.ComponentType<{ page: SettingsNavKey; userId: number }>
>;

const SettingsPageError = ({
  page,
  error,
  reset,
}: {
  error: unknown;
  page: SettingsNavKey;
  reset: () => void;
}) => {
  const t = useTranslations("core.auth.settings");
  const errors = useTranslations("core.global.errors");
  const { reset: resetQueries } = useQueryErrorResetBoundary();
  const Icon = SETTINGS_NAV_ICONS[page];
  const forbidden =
    error instanceof Error && "status" in error && error.status === 403;
  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>
          {t("load_error.title", { page: t(`nav.${page}`) })}
        </EmptyTitle>
        <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
      </EmptyHeader>
      {!forbidden && (
        <EmptyContent>
          <Button
            onClick={() => {
              resetQueries();
              reset();
            }}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden weight="duotone" />
            {errors("try_again")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
};

export const NextSettingsPage = ({
  before,
  page,
  userId,
  children,
}: {
  before: React.ReactNode;
  children: React.ReactNode;
  page: SettingsNavKey;
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.nav");
  const Page = pages[page];
  return (
    <CatchBoundary
      errorComponent={({ error, reset }) => (
        <>
          {before}
          <SettingsPageError error={error} page={page} reset={reset} />
          {children}
        </>
      )}
      getResetKey={() => `${userId}:${page}`}
    >
      <React.Suspense
        fallback={
          <div
            aria-busy="true"
            className="flex flex-col gap-5"
            data-settings-loading=""
          >
            <SettingsPageHeading page={page} title={t(page)} />
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        }
      >
        {before}
        <div className="flex min-w-0 flex-col gap-5">
          <Page page={page} userId={userId} />
        </div>
        {children}
      </React.Suspense>
    </CatchBoundary>
  );
};

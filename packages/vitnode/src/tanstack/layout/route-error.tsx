import type { AbstractIntlMessages } from "use-intl";

import { useQueryClient } from "@tanstack/react-query";
import { rootRouteId, useMatch, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { IntlProvider } from "use-intl";

import { publicPathnameOf, resolveLocale } from "../i18n/locale";
import { GLOBAL_NAMESPACE, intlQueryOptions } from "../i18n/query";
import { getIntlRuntime } from "../i18n/runtime";
import { serverReportScript } from "./dev-error-report";
import { Error500Page } from "./not-found";

const DevErrorOverlay = lazy(async () => ({
  default: (await import("./dev-error-overlay")).DevErrorOverlay,
}));

const DevErrorDetails = ({ error }: { error: unknown }) => (
  <>
    <script
      // oxlint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{
        __html: typeof window === "undefined" ? serverReportScript(error) : "",
      }}
      suppressHydrationWarning
    />
    <Suspense fallback={null}>
      <DevErrorOverlay error={error} />
    </Suspense>
  </>
);

// The strings the 500 page and `ErrorActions` read, for when the real ones
// never loaded: the root route failing is often the messages failing.
const FALLBACK_MESSAGES = {
  core: {
    global: {
      back_home: "Back to home",
      errors: {
        try_again: "Try again",
        "500": {
          desc: "The problem is on our server, not with you. Try again in a moment.",
          title: "This page didn’t load",
        },
      },
      go_back: "Go back",
    },
  },
} satisfies AbstractIntlMessages;

const FALLBACK_LOCALE = "en";

const resolveErrorIntl = (
  publicPathname: string,
  readMessages: (locale: string) => AbstractIntlMessages | undefined,
) => {
  try {
    const locale = resolveLocale(publicPathname);
    const messages = readMessages(locale);

    if (messages)
      return { locale, messages, timeZone: getIntlRuntime().timeZone };
  } catch {
    // `configureIntl` never ran, which may well be the error being shown.
  }

  return { locale: FALLBACK_LOCALE, messages: FALLBACK_MESSAGES };
};

/**
 * The root route's error replaces its component - and with it
 * `VitNodeRootProviders`, translations included. Provides `core.global` again:
 * from the cache when the root loader got that far, in English otherwise.
 */
const RootErrorIntl = ({ children }: { children: React.ReactNode }) => {
  const queryClient = useQueryClient();
  const publicPathname = useRouterState({
    select: ({ location }) => publicPathnameOf(location),
  });

  const intl = resolveErrorIntl(
    publicPathname,
    locale =>
      queryClient.getQueryData(
        intlQueryOptions({ locale, namespaces: [GLOBAL_NAMESPACE] }).queryKey,
      )?.messages,
  );

  return <IntlProvider {...intl}>{children}</IntlProvider>;
};

/**
 * The router's `defaultErrorComponent`: the 500 page, plus - in development
 * only - an overlay with the error's details. On the root route, where
 * `VitNodeRootProviders` is not mounted, it provides its own `core.global`
 * messages, so `actions` may only read those.
 */
export const RouteErrorPage = ({
  actions,
  error,
}: {
  actions?: React.ReactNode;
  error: unknown;
}) => {
  const isRoot = useMatch({
    select: ({ routeId }) => routeId === rootRouteId,
    shouldThrow: false,
    strict: false,
  });

  const page = (
    <>
      <Error500Page actions={actions} />
      {process.env.NODE_ENV === "development" && (
        <DevErrorDetails error={error} />
      )}
    </>
  );

  return isRoot ? <RootErrorIntl>{page}</RootErrorIntl> : page;
};

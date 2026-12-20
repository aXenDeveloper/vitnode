import { useSuspenseQuery } from "@tanstack/react-query";
import React, { createElement } from "react";
import { IntlProvider, useMessages } from "use-intl";

import { IntlProvider as CoreIntlProvider } from "@/lib/i18n/provider";

import { useLocale } from "./locale";
import { GLOBAL_NAMESPACE, intlQueryOptions } from "./query";
import { getIntlRuntime } from "./runtime";

/**
 * Provides translations for a subtree: loads the given message namespaces for
 * the current locale (suspending until they arrive) and mounts `use-intl`'s
 * provider with them, so `useTranslations` works below it.
 *
 * Plugin pages get their declared `messages` automatically; reach for this in
 * the app's own routes, layouts and components that render outside one - a
 * breadcrumb crumb with its own strings, for example. Warm the same namespaces
 * in the route's loader with `intlQueryOptions` to avoid a waterfall. When the
 * provider above already holds every namespace (the route declared them), it
 * renders its children as they are: no request and no suspense, so a server
 * render paints them in its first chunk instead of streaming them in after.
 *
 * @example
 * ```tsx
 * import { RouteMessages } from "@vitnode/core/tanstack/i18n";
 *
 * <RouteMessages namespaces={["core.global", "@vitnode/blog.post"]}>
 *   <PostTitle />
 * </RouteMessages>;
 * ```
 */
export const RouteMessages = ({
  children,
  inherit = false,
  namespaces = [GLOBAL_NAMESPACE],
}: {
  children: React.ReactNode;
  /**
   * Keeps the messages of the provider above and adds these namespaces to
   * them, for a subtree that also renders strings its route already loaded.
   * Off: the subtree sees only `namespaces`.
   */
  inherit?: boolean;
  /** Message namespaces to load, e.g. `@vitnode/blog.post`. Defaults to `core.global`. */
  namespaces?: readonly string[];
}) => {
  const parent = useParentMessages();
  if (namespaces.every(namespace => hasNamespace(parent, namespace))) {
    return <>{children}</>;
  }

  return (
    <LoadedRouteMessages
      inherited={inherit ? parent : null}
      namespaces={namespaces}
    >
      {children}
    </LoadedRouteMessages>
  );
};

/** `extra` laid over `base`, objects merged key by key. Pure. */
const mergeMessages = (base: unknown, extra: unknown): unknown => {
  if (
    !base ||
    typeof base !== "object" ||
    !extra ||
    typeof extra !== "object"
  ) {
    return extra ?? base;
  }
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    merged[key] = mergeMessages(merged[key], value);
  }

  return merged;
};

/** Whether `messages` holds `namespace`: `core.reactions` is `messages.core.reactions`. */
const hasNamespace = (messages: unknown, namespace: string): boolean => {
  let node = messages;
  for (const key of namespace.split(".")) {
    if (!node || typeof node !== "object") return false;
    node = (node as Record<string, unknown>)[key];
  }

  return node !== undefined;
};

/** The messages of the `use-intl` provider above, or `null` outside one. */
const useParentMessages = (): unknown => {
  try {
    // oxlint-disable-next-line react-hooks/rules-of-hooks -- called on every render; the catch is for the root one, which has no provider above it
    return useMessages();
  } catch {
    return null;
  }
};

const LoadedRouteMessages = ({
  children,
  inherited,
  namespaces,
}: {
  children: React.ReactNode;
  /** The parent's messages to keep, or `null` to provide only `namespaces`. */
  inherited: unknown;
  namespaces: readonly string[];
}) => {
  const locale = useLocale();
  const { data } = useSuspenseQuery(intlQueryOptions({ locale, namespaces }));

  const { hostIntlProvider, timeZone } = getIntlRuntime();

  const messages = React.useMemo(
    () =>
      inherited
        ? (mergeMessages(inherited, data.messages) as typeof data.messages)
        : data.messages,
    [data.messages, inherited],
  );
  const intlProps = { locale, messages, timeZone };

  const provided = (
    <IntlProvider {...intlProps}>
      <CoreIntlProvider {...intlProps}>{children}</CoreIntlProvider>
    </IntlProvider>
  );

  if (!hostIntlProvider) return provided;

  // `createElement` rather than JSX: the component comes out of the registry, so
  // naming it in render would read as one declared there - which is the thing
  // that remounts a subtree every render, and what `static-components` bans. It
  // is a single module-scope reference registered once per process, so the
  // element type is stable and nothing below it ever remounts.
  //
  // `children` goes in the props rather than in `createElement`'s third
  // argument because `HostIntlProvider` requires it - `use-intl`'s own
  // `IntlProvider` does, and widening the registry's type to make it optional
  // would stop that provider satisfying it. It is the same element either way.
  // oxlint-disable-next-line react/no-children-prop
  return createElement(hostIntlProvider, { ...intlProps, children: provided });
};

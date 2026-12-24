import { useLoaderData, useNavigate, useParams } from "@tanstack/react-router";
import { createElement, Suspense, useCallback } from "react";

import type {
  CheckedPluginRouteModule,
  PluginRouteBreadcrumbGroup,
  PluginRouteBreadcrumbProps,
} from "@/routing";

import type {
  RouteBreadcrumbDeferred,
  RouteBreadcrumbProps,
} from "../breadcrumb/model";
import type { RuntimePluginRoutePageProps } from "./loader-data";
import type { PluginRouteModuleRef } from "./module-ref";

import { breadcrumbDeferred } from "../breadcrumb/model";
import { RouteMessages } from "../i18n/route-messages";
import { PendingOutlet } from "../pending/guard-pending";
import {
  hasPluginRouteLoaderData,
  pluginRouteLoaderData,
  pluginRoutePageProps,
  pluginRouteSearch,
} from "./loader-data";

const withMessages = (
  namespaces: readonly string[],
  children: React.ReactNode,
): React.ReactElement =>
  namespaces.length === 0 ? (
    // Wrapped, because React 19's `ReactNode` includes a promise and lint rules
    // would read a component returning one as async.
    <>{children}</>
  ) : (
    <RouteMessages namespaces={namespaces}>{children}</RouteMessages>
  );

const usePluginRouteNavigate = (): RuntimePluginRoutePageProps["navigate"] => {
  const navigate = useNavigate();

  return useCallback(
    async ({ resetScroll, search }) => {
      await navigate({
        ...(resetScroll === undefined ? {} : { resetScroll }),
        search,
      } as Parameters<typeof navigate>[0]);
    },
    [navigate],
  );
};

const usePluginRoutePageProps = () =>
  pluginRoutePageProps(
    useLoaderData({ strict: false }),
    useParams({ strict: false }),
    usePluginRouteNavigate(),
  );

export const pluginPageComponent = (
  module: CheckedPluginRouteModule,
  namespaces: readonly string[],
): React.FunctionComponent => {
  const Page = module.component as React.FunctionComponent<
    Record<string, unknown>
  >;

  return function PluginPage() {
    // `createElement` rather than JSX, here and below: JSX on an element type
    // out of a module reads as a component defined during render.
    return withMessages(
      namespaces,
      createElement(Page, { ...usePluginRoutePageProps() }),
    );
  };
};

export const pluginLayoutComponent = (
  module: CheckedPluginRouteModule,
  namespaces: readonly string[],
): React.FunctionComponent => {
  const Layout = module.component as React.FunctionComponent<
    Record<string, unknown>
  >;

  return function PluginLayout() {
    return withMessages(
      namespaces,
      // The plugin declares `children` as the layout's own prop. Applied last,
      // so a loader that returned a key of that name cannot displace the
      // outlet.
      createElement(Layout, {
        ...usePluginRoutePageProps(),
        // oxlint-disable-next-line react/no-children-prop
        children: <PendingOutlet />,
      }),
    );
  };
};

/**
 * A module's `notFound` screen, inside the route's own messages - it is
 * rendered by the router in place of the page, so outside the page's provider.
 */
export const pluginNotFoundComponent = (
  NotFound: React.ComponentType,
  namespaces: readonly string[],
): React.FunctionComponent =>
  function PluginRouteNotFound() {
    return withMessages(namespaces, createElement(NotFound));
  };

/** A crumb the module actually draws: the component half of either spelling. */
type DeclaredBreadcrumb = React.ComponentType<
  PluginRouteBreadcrumbProps<unknown>
>;

const isBreadcrumbGroup = (
  value: unknown,
): value is PluginRouteBreadcrumbGroup =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as PluginRouteBreadcrumbGroup).group === "function";

export const pluginRouteBreadcrumb = (
  module: PluginRouteModuleRef,
  namespaces: readonly string[],
): RouteBreadcrumbDeferred => {
  let built:
    | undefined
    | {
        component: React.FunctionComponent<RouteBreadcrumbProps>;
        declared: DeclaredBreadcrumb;
      };

  const componentFor = (declared: DeclaredBreadcrumb) => {
    if (built?.declared !== declared) {
      built = {
        component: function PluginRouteBreadcrumb(props: RouteBreadcrumbProps) {
          // A route that answered `notFound()` (or failed) has no data to
          // draw its crumb from; the trail stops at its parent instead.
          if (!hasPluginRouteLoaderData(props.loaderData)) return null;
          const loaderData = pluginRouteLoaderData(props.loaderData);

          return (
            <Suspense>
              {withMessages(
                namespaces,
                createElement(declared, {
                  loaderData,
                  params: props.params,
                  search: pluginRouteSearch(props.loaderData),
                }),
              )}
            </Suspense>
          );
        },
        declared,
      };
    }

    return built.component;
  };

  return breadcrumbDeferred(
    () => {
      const loaded = module.current;

      if (loaded === undefined) return undefined;
      const declared = loaded.route.breadcrumb;
      if (declared === undefined || declared === false || declared === null) {
        return false;
      }

      // A group draws its own `<BreadcrumbItem>`s, so it stays a group all the
      // way to the trail. Only the component inside it is wrapped.
      return isBreadcrumbGroup(declared)
        ? { group: componentFor(declared.group) }
        : componentFor(declared);
    },
    listener => module.subscribe(listener),
  );
};

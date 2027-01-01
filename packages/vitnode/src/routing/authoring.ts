import type {
  PluginRouteBreadcrumbDeclaration,
  PluginRouteContext,
  PluginRouteHead,
  PluginRouteHeadArgs,
  PluginRouteLoadArgs,
  PluginRouteLoadComponentsArgs,
  PluginRouteOptions,
} from "./module";

type UnknownLoaderData =
  "definePluginRoute: `loaderData` is typed only when `load` is declared ABOVE `head`";

/**
 * `PluginRouteOptions`, arranged so a plugin's `load` types its `head` and its
 * breadcrumb. `@vitnode/core/tanstack/plugin-routes` binds `TContext` to the
 * richer context it provides; `definePluginRoute` below pins it to
 * {@link PluginRouteContext}, which every host guarantees.
 */
export type AuthoredPluginRouteOptions<TData, TSearch, TContext> = Omit<
  PluginRouteOptions<TData, TSearch, TContext>,
  "breadcrumb" | "head" | "load" | "loadComponents"
> & {
  breadcrumb?: PluginRouteBreadcrumbDeclaration<TData, NoInfer<TSearch>>;
  head?: (
    args: PluginRouteHeadArgs<NoInfer<TData>, NoInfer<TSearch>>,
  ) => PluginRouteHead;
  load?: (
    args: PluginRouteLoadArgs<NoInfer<TSearch>, TContext>,
  ) => Promise<TData> | TData;
  loadComponents?: (
    args: PluginRouteLoadComponentsArgs<NoInfer<TData>>,
  ) => Promise<unknown> | undefined;
};

/**
 * A page module's route options - `load`, `head`, `breadcrumb` and friends -
 * exported as `route` next to the page's default component. Declare `load`
 * before `head` so `head` and `breadcrumb` receive typed `loaderData`.
 *
 * @example
 * ```ts
 * import { definePluginRoute } from "@vitnode/core/routing";
 *
 * export const route = definePluginRoute({
 *   head: ({ params }) => ({ title: params.slug }),
 * });
 * ```
 */
export const definePluginRoute = <
  TData = UnknownLoaderData,
  TSearch = Record<string, never>,
>(
  options: AuthoredPluginRouteOptions<TData, TSearch, PluginRouteContext>,
): PluginRouteOptions<TData, TSearch> => options;

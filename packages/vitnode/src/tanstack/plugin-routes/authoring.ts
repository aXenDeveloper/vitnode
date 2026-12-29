import type { QueryClient } from "@tanstack/react-query";

import type {
  AuthoredPluginRouteOptions,
  PluginRouteBreadcrumbGroup,
  PluginRouteContext,
  PluginRouteOptions,
} from "@/routing";

import type { AdminAccessState } from "../admin/session-api";
import type { AuthState } from "../auth/state";

/**
 * What every route mounted by `withVitNodeRoutes` can count on: the locale and
 * the query client a loader warms its data through. A field a particular host
 * happens to carry stays invisible here.
 */
export interface RouteLoadContext extends PluginRouteContext {
  queryClient: QueryClient;
}

/**
 * The signed-in half of {@link AuthState}. The guard behind `requires:
 * "authenticated"` has already redirected every anonymous visitor, so a loader
 * reads `auth.user.id` without a check.
 */
export type AuthenticatedState = Extract<AuthState, { isAuthenticated: true }>;

/** {@link RouteLoadContext} for a route that declared `requires`. */
export interface AuthenticatedRouteLoadContext extends RouteLoadContext {
  /** Resolved by the guard before `load` runs, so never anonymous here. */
  auth: AuthenticatedState;
}

/** {@link RouteLoadContext} for a route in the `admin` area. */
export interface AdminRouteLoadContext extends RouteLoadContext {
  /** Resolved by the AdminCP shell, which a route in this area renders inside. */
  adminAccess: AdminAccessState;
}

/**
 * Declares a plugin page's data and head: `load` runs as the route's loader
 * (SSR and client navigation) and `head` builds its metadata. A page module
 * exports it as `route`, next to its default-exported component, which
 * receives the loaded data as `loaderData`.
 *
 * Use {@link defineAuthenticatedRoute} for a page declared with `requires`, and
 * {@link defineAdminRoute} for one in the `admin` area.
 *
 * `auth` and `adminAccess` exist only on the contexts of those two, so asking
 * for one elsewhere is a type error rather than an `undefined` at runtime.
 *
 * @example
 * ```tsx
 * import type { PluginRoutePageProps } from "@vitnode/core/routing";
 *
 * import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
 *
 * const loadPost = async (slug: string) => ({ title: slug });
 *
 * export const route = defineRoute({
 *   load: async ({ params }) => await loadPost(params.slug),
 *   head: ({ loaderData }) => ({ title: loaderData?.title }),
 * });
 *
 * const PostPage = ({ loaderData }: PluginRoutePageProps<Awaited<ReturnType<typeof loadPost>>>) => (
 *   <h1>{loaderData.title}</h1>
 * );
 *
 * export default PostPage;
 * ```
 */
export const defineRoute = <TData = never, TSearch = Record<string, never>>(
  options: AuthoredPluginRouteOptions<TData, TSearch, RouteLoadContext>,
): PluginRouteOptions<TData, TSearch, RouteLoadContext> => options;

/** {@link defineRoute}, for a route that declared `requires`. */
export const defineAuthenticatedRoute = <
  TData = never,
  TSearch = Record<string, never>,
>(
  options: AuthoredPluginRouteOptions<
    TData,
    TSearch,
    AuthenticatedRouteLoadContext
  >,
): PluginRouteOptions<TData, TSearch, AuthenticatedRouteLoadContext> => options;

/** {@link defineRoute}, for a route in the `admin` area. */
export const defineAdminRoute = <
  TData = never,
  TSearch = Record<string, never>,
>(
  options: AuthoredPluginRouteOptions<TData, TSearch, AdminRouteLoadContext>,
): PluginRouteOptions<TData, TSearch, AdminRouteLoadContext> => options;

/**
 * Declares that a route contributes several crumbs rather than one label.
 * Generic where `breadcrumbGroup` is not, so a group reads this route's own
 * `loaderData` and `search` with their real types.
 */
export const routeBreadcrumbGroup = <TData = unknown, TSearch = unknown>(
  group: PluginRouteBreadcrumbGroup<TData, TSearch>["group"],
): PluginRouteBreadcrumbGroup<TData, TSearch> => ({ group });

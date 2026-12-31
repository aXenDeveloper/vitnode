import type { AnyRoute } from "@tanstack/react-router";

import { createRootRoute, createRoute } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";

import type { PluginRouteDeclaration } from "@/routing";

import { definePluginRoutes, index, layout, lazy, page } from "@/routing";

import type { PluginRoutePageHead } from "./mount";

import { fileRoutePaths } from "./collision";
import { PLUGIN_ROUTES_ROUTE_ID } from "./container";
import { withVitNodeRoutes } from "./mount";
import { pluginRouteSpecs } from "./specs";

/** A page module, as a `lazy()` that resolves without a bundler. */
const lazyModule = (
  module: Record<string, unknown> = { default: () => null },
) => lazy(async () => await Promise.resolve(module));

/** One plugin's tree, as the specs a router is built from. */
const specsOf = (...routes: PluginRouteDeclaration[]) =>
  pluginRouteSpecs([
    { pluginId: "plugin", routes: definePluginRoutes(routes) },
  ]);

const pageAt = (path: string) => page(path, { component: lazyModule() });

/** The id VitNode derives for a page at `path`, which diagnostics name. */
const idOf = (path: string) => `plugin:page#${path}`;

/** The host's own binding, which is all this composition needs of one. */
const pageHead: PluginRoutePageHead = ({ description, robots, title }) => ({
  meta: [
    ...(robots ? [{ content: robots, name: "robots" }] : []),
    ...(title ? [{ title: `${title} - VitNode` }] : []),
    ...(description ? [{ content: description, name: "description" }] : []),
  ],
});

const mount = (tree: AnyRoute, specs: ReturnType<typeof pluginRouteSpecs>) =>
  withVitNodeRoutes(tree, specs, { pageHead });

const optionsOf = (route: AnyRoute): { id?: string; path?: string } =>
  route.options;

describe("withVitNodeRoutes", () => {
  const appTree = () => {
    const root = createRootRoute();

    return root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/" }),
      createRoute({ getParentRoute: () => root, path: "/discover" }),
    ]);
  };

  const containerOf = (tree: AnyRoute): AnyRoute | undefined =>
    (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );

  const pluginChildren = (tree: AnyRoute) =>
    (containerOf(tree)?.children ?? []).map(
      (child: AnyRoute) => optionsOf(child).path,
    );

  it("mounts one route per plugin route, under the plugin container", () => {
    const tree = mount(appTree(), specsOf(pageAt("/example")));

    expect(pluginChildren(tree)).toEqual(["/example"]);
    expect(fileRoutePaths(tree)).toEqual(["/", "/discover"]);
  });

  it("leaves the app route tree alone when no plugin declares a route", () => {
    const tree = withVitNodeRoutes(appTree(), [], { pageHead });

    expect(containerOf(tree)).toBeUndefined();
    expect(tree.children).toHaveLength(2);
  });

  /**
   * Vite re-evaluates the module that composes the tree without re-evaluating
   * `routeTree.gen.ts`, so the composition runs more than once against the same
   * root route object.
   */
  it("replaces the plugin subtree rather than appending a second copy", () => {
    const tree = appTree();

    mount(tree, specsOf(pageAt("/page")));
    mount(tree, specsOf(pageAt("/page")));

    expect(pluginChildren(tree)).toEqual(["/page"]);
    expect(tree.children).toHaveLength(3);
  });

  /**
   * A second pass is handed the tree the first one mutated, so "no plugin
   * declares a route" has to take the subtree off: with an early return the
   * page would answer until the server was restarted.
   */
  it("takes the plugin subtree off again when the last plugin goes away", () => {
    const tree = appTree();

    mount(tree, specsOf(pageAt("/page")));
    expect(containerOf(tree)).toBeDefined();

    withVitNodeRoutes(tree, [], { pageHead });

    expect(containerOf(tree)).toBeUndefined();
    expect(fileRoutePaths(tree)).toEqual(["/", "/discover"]);
    expect(tree.children).toHaveLength(2);
  });

  it("hangs the subtree from the route it is told to, not from the root", () => {
    const root = createRootRoute();
    const shell = createRoute({ getParentRoute: () => root, id: "_main" });

    shell.addChildren([
      createRoute({ getParentRoute: () => shell, path: "/" }),
    ]);

    const tree = withVitNodeRoutes(
      root.addChildren([shell]),
      specsOf(pageAt("/page")),
      { mountUnder: { main: shell }, pageHead },
    );

    expect(containerOf(tree)).toBeUndefined();
    expect(pluginChildren(shell)).toEqual(["/page"]);
    // The shell keeps the children it already had.
    expect(shell.children).toHaveLength(2);
  });

  /**
   * The routing layer does not know which application it is being built for, so
   * it cannot see this collision.
   */
  it("refuses a plugin route that would shadow one of the app’s own pages", () => {
    expect(() => mount(appTree(), specsOf(pageAt("/discover")))).toThrow(
      /discover/,
    );
  });
});

/**
 * Which shell a plugin page is framed by: one subtree per shell, hung from the
 * route the host named for it. Nothing here rewrites a path, both shells are
 * pathless.
 */
describe("plugin route areas", () => {
  const adminRoute = (path = "/admin/reports") =>
    page(path, { area: "admin", component: lazyModule() });

  const blankRoute = (path = "/kiosk") =>
    page(path, { area: "blank", component: lazyModule() });

  /** A root with both shells, each already holding a page of the app's own. */
  const shells = () => {
    const root = createRootRoute();
    const main = createRoute({ getParentRoute: () => root, id: "_main" });
    const admin = createRoute({ getParentRoute: () => root, id: "_admin" });

    main.addChildren([createRoute({ getParentRoute: () => main, path: "/" })]);
    admin.addChildren([
      createRoute({ getParentRoute: () => admin, path: "/admin/core" }),
    ]);

    return { admin, main, tree: root.addChildren([admin, main]) };
  };

  const containersOf = (parent: AnyRoute): AnyRoute[] =>
    (parent.children ?? []).filter(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );

  const containerOf = (parent: AnyRoute): AnyRoute | undefined =>
    containersOf(parent)[0];

  const mountedPaths = (parent: AnyRoute): (string | undefined)[] =>
    (containerOf(parent)?.children ?? []).map(
      (child: AnyRoute) => optionsOf(child).path,
    );

  it("mounts each route under the shell its area names", () => {
    const { admin, main, tree } = shells();

    withVitNodeRoutes(tree, specsOf(pageAt("/example"), adminRoute()), {
      mountUnder: { admin, main },
      pageHead,
    });

    expect(mountedPaths(main)).toEqual(["/example"]);
    expect(mountedPaths(admin)).toEqual(["/admin/reports"]);
    // Neither shell lost the page it already had.
    expect(main.children).toHaveLength(2);
    expect(admin.children).toHaveLength(2);
  });

  it("mounts a blank route under the root, outside both shells", () => {
    const { admin, main, tree } = shells();

    withVitNodeRoutes(tree, specsOf(pageAt("/example"), blankRoute()), {
      mountUnder: { admin, blank: tree, main },
      pageHead,
    });

    expect(mountedPaths(tree)).toEqual(["/kiosk"]);
    expect(mountedPaths(main)).toEqual(["/example"]);
    expect(containerOf(admin)).toBeUndefined();
    expect(tree.children).toHaveLength(3);
  });

  it("hangs a blank route from the root when the host named no shells", () => {
    const { tree } = shells();

    withVitNodeRoutes(tree, specsOf(blankRoute()), { pageHead });

    expect(mountedPaths(tree)).toEqual(["/kiosk"]);
  });

  /**
   * Falling back to the other shell would put an AdminCP page on the public
   * site, outside the admin session guard.
   */
  it("refuses a route whose area this application has not named", () => {
    const { main, tree } = shells();

    expect(() =>
      withVitNodeRoutes(tree, specsOf(adminRoute()), {
        mountUnder: { main },
        pageHead,
      }),
    ).toThrow(/plugin:page#\/admin\/reports.*"admin" area.*no mount point/s);
  });

  it("still refuses it when the host named no shells at all", () => {
    const { tree } = shells();

    expect(() =>
      withVitNodeRoutes(tree, specsOf(adminRoute()), { pageHead }),
    ).toThrow(/"admin" area/);
  });

  /**
   * Both shells are pathless, so `main` and `admin` at one pathname are one URL
   * claimed twice. `pluginRouteSpecs` refuses it before anything is mounted.
   */
  it("refuses two plugins whose areas claim one pathname", () => {
    expect(() =>
      pluginRouteSpecs([
        {
          pluginId: "plugin",
          routes: definePluginRoutes([pageAt("/reports")]),
        },
        {
          pluginId: "other",
          routes: definePluginRoutes([adminRoute("/reports")]),
        },
      ]),
    ).toThrow(/collision on "\/reports"/);
  });

  /**
   * A route id is derived from the kind and the path, so these are two routes
   * with one identity.
   */
  it("refuses one plugin claiming a pathname in both areas", () => {
    expect(() => specsOf(pageAt("/reports"), adminRoute("/reports"))).toThrow(
      /Duplicate plugin route "plugin:page#\/reports"/,
    );
  });

  it("mounts two areas whose paths genuinely differ", () => {
    const { admin, main, tree } = shells();

    withVitNodeRoutes(tree, specsOf(pageAt("/reports"), adminRoute()), {
      mountUnder: { admin, main },
      pageHead,
    });

    expect(mountedPaths(main)).toEqual(["/reports"]);
    expect(mountedPaths(admin)).toEqual(["/admin/reports"]);
  });

  /**
   * Idempotence, per shell: the AdminCP's container comes off when its last
   * plugin route goes, and the public one survives that.
   */
  it("clears one shell's subtree without touching the other's", () => {
    const { admin, main, tree } = shells();

    withVitNodeRoutes(tree, specsOf(pageAt("/example"), adminRoute()), {
      mountUnder: { admin, main },
      pageHead,
    });
    expect(containerOf(admin)).toBeDefined();

    withVitNodeRoutes(tree, specsOf(pageAt("/example")), {
      mountUnder: { admin, main },
      pageHead,
    });

    expect(containerOf(admin)).toBeUndefined();
    expect(admin.children).toHaveLength(1);
    expect(mountedPaths(main)).toEqual(["/example"]);
  });

  /**
   * Two containers under one parent would be two children with one id, a router
   * invariant failure.
   */
  it("shares one container when two areas name the same route", () => {
    const { main, tree } = shells();

    withVitNodeRoutes(tree, specsOf(pageAt("/example"), adminRoute()), {
      mountUnder: { admin: main, main },
      pageHead,
    });

    expect(containersOf(main)).toHaveLength(1);
    expect(mountedPaths(main)).toEqual(["/admin/reports", "/example"]);
  });

  /**
   * The collision check walks the tree from its root, so it sees the AdminCP's
   * own pages too.
   */
  it("refuses an admin route that shadows one of the AdminCP's own pages", () => {
    const { admin, main, tree } = shells();

    expect(() =>
      withVitNodeRoutes(tree, specsOf(adminRoute("/admin/core")), {
        mountUnder: { admin, main },
        pageHead,
      }),
    ).toThrow(/\/admin\/core/);
  });
});

/**
 * A plugin's own hierarchy, as actual parent and child routes: a layout is a
 * real TanStack parent with its pages underneath.
 */
describe("a nested plugin subtree", () => {
  const guide = () =>
    layout("/example/guide", {
      component: lazyModule(),
      children: [
        index({ component: lazyModule() }),
        page(":topic", { component: lazyModule() }),
      ],
    });

  const mounted = () => {
    const root = createRootRoute();
    const tree = withVitNodeRoutes(
      root.addChildren([
        createRoute({ getParentRoute: () => root, path: "/" }),
      ]),
      specsOf(guide()),
      { pageHead },
    );

    const container = (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );

    return { container: container as AnyRoute, tree };
  };

  it("mounts the layout at the container and its pages inside it", () => {
    const { container } = mounted();
    const layout = (container.children ?? [])[0] as AnyRoute;

    expect((container.children ?? []).map(optionsOf).map(o => o.path)).toEqual([
      "/example/guide",
    ]);
    expect((layout.children ?? []).map(optionsOf).map(o => o.path)).toEqual([
      "/",
      "/$topic",
    ]);
  });

  it("makes each nested route a child of its own plugin's layout", () => {
    const { container } = mounted();
    const layout = (container.children ?? [])[0] as AnyRoute;

    // `getParentRoute` rather than `parentRoute`, which a route only resolves
    // once a router initialises it - and no router is created here.
    expect(layout.children).toHaveLength(2);
    for (const child of layout.children ?? []) {
      const parentOf = (child as AnyRoute).options.getParentRoute as
        | (() => AnyRoute)
        | undefined;

      expect(parentOf?.()).toBe(layout);
    }
  });

  /**
   * A layout is checked too: one beside an application's own route of the same
   * path is two routes competing for one subtree.
   */
  it.each([
    ["a nested page", "/example/guide/$topic"],
    ["a layout", "/example/guide"],
  ])("refuses a plugin route that shadows the app's %s", (_label, appPath) => {
    const root = createRootRoute();
    const tree = root.addChildren([
      createRoute({ getParentRoute: () => root, path: appPath }),
    ]);

    expect(() =>
      withVitNodeRoutes(tree, specsOf(guide()), { pageHead }),
    ).toThrow(/conflicts with application route/);
  });
});

/**
 * Plugin-vs-application collisions, compared by the URLs a route matches:
 * `/users/$id` and `/users/:userId` are the same route spelled two ways.
 */
describe("plugin ↔ application collisions", () => {
  const treeWith = (...paths: string[]) => {
    const root = createRootRoute();

    return root.addChildren(
      paths.map(path => createRoute({ getParentRoute: () => root, path })),
    );
  };

  const mountOne = (tree: AnyRoute, path: string) =>
    mount(tree, specsOf(pageAt(path)));

  it.each([
    ["/users/$id", "/users/:userId"],
    ["/blog/$slug/comments", "/blog/:postId/comments"],
    ["/discover", "/discover"],
  ] as const)("refuses app %s against plugin %s", (appPath, pluginPath) => {
    expect(() => mountOne(treeWith(appPath), pluginPath)).toThrow(
      /conflicts with application route/,
    );
  });

  it.each([
    ["/users/new", "/users/:id"],
    ["/users/$id", "/users/new"],
    ["/discover", "/example"],
  ] as const)("allows app %s beside plugin %s", (appPath, pluginPath) => {
    expect(() => mountOne(treeWith(appPath), pluginPath)).not.toThrow();
  });

  it("names the plugin route, its canonical path and the app route it hit", () => {
    let message = "";

    try {
      mountOne(treeWith("/users/$id"), "/users/:userId");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain(idOf("/users/:userId"));
    expect(message).toContain("/users/:userId");
    expect(message).toContain("/users/$id");
  });
});

/**
 * What the application already claims. A TanStack route can be a page and a
 * layout at once, and a pathless route claims nothing.
 */
describe("fileRoutePaths", () => {
  it("includes a route that has both a path and children", () => {
    const root = createRootRoute();
    const blog = createRoute({ getParentRoute: () => root, path: "/blog" });

    blog.addChildren([
      createRoute({ getParentRoute: () => blog, path: "/" }),
      createRoute({ getParentRoute: () => blog, path: "/$slug" }),
    ]);

    expect(fileRoutePaths(root.addChildren([blog]))).toEqual([
      "/blog",
      "/blog/",
      "/blog/$slug",
    ]);
  });

  it("does not let a pathless layout claim a URL", () => {
    const root = createRootRoute();
    const layout = createRoute({ getParentRoute: () => root, id: "_shell" });

    layout.addChildren([
      createRoute({ getParentRoute: () => layout, path: "/settings" }),
    ]);

    expect(fileRoutePaths(root.addChildren([layout]))).toEqual(["/settings"]);
  });

  it("excludes the plugin container and everything under it", () => {
    const tree = mount(
      (() => {
        const root = createRootRoute();

        return root.addChildren([
          createRoute({ getParentRoute: () => root, path: "/discover" }),
        ]);
      })(),
      specsOf(pageAt("/page")),
    );

    expect(fileRoutePaths(tree)).toEqual(["/discover"]);
  });

  it("protects a parent route that is also a page", () => {
    const root = createRootRoute();
    const blog = createRoute({ getParentRoute: () => root, path: "/blog" });

    blog.addChildren([
      createRoute({ getParentRoute: () => blog, path: "/$slug" }),
    ]);

    expect(() =>
      mount(root.addChildren([blog]), specsOf(pageAt("/blog"))),
    ).toThrow(/conflicts with application route/);
  });
});

/** What the loader hands a plugin, asserted by calling it. */
describe("a plugin route's loader", () => {
  /** The host's context, with a field of its own that no route was promised. */
  const queryClient = { marker: "the host's own" } as never;
  const context = {
    locale: "pl",
    queryClient,
    somethingOnlyThisHostHas: "should not cross",
  };

  const loaderOf = (module: Record<string, unknown>, messages?: string[]) => {
    const root = createRootRoute();
    const tree = mount(
      root.addChildren([
        createRoute({ getParentRoute: () => root, path: "/" }),
      ]),
      specsOf(page("/page", { component: lazyModule(module), messages })),
    );

    const container = (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );
    const [mounted] = (container?.children ?? []) as AnyRoute[];
    const loader = mounted.options.loader as (
      args: unknown,
    ) => Promise<{ data: unknown; search: unknown }>;

    return async (
      deps: Record<string, unknown>,
      hostContext: unknown = context,
    ) =>
      await loader({ context: hostContext, deps, params: { slug: "hello" } });
  };

  it("uses the same message query to warm the page and translate in load", async () => {
    const query = vi.fn(
      async () =>
        await Promise.resolve({
          messages: { notes: { title: "Notatki" } },
        }),
    );
    const loader = loaderOf(
      {
        default: () => null,
        route: {
          load: ({ t }: { t: (key: string) => string }) => t("notes.title"),
        },
      },
      ["notes"],
    );

    const result = await loader({}, { locale: "pl", queryClient: { query } });

    expect(result.data).toBe("Notatki");
    expect(query).toHaveBeenCalledTimes(1);
  });

  /**
   * Applied here rather than registered on the route, because `validateSearch`
   * runs before the lazy module is fetched.
   */
  it("applies `parseSearch` and hands the result to `load`", async () => {
    const load = vi.fn(() => "loaded");
    const result = await loaderOf({
      default: () => null,
      route: {
        load,
        parseSearch: (input: unknown) => ({
          from: (input as { from?: unknown }).from === "index" ? "index" : "",
        }),
      },
    })({ from: "index", junk: "dropped" });

    expect(result.search).toEqual({ from: "index" });
    expect(result.data).toBe("loaded");
    expect(load).toHaveBeenCalledWith(
      expect.objectContaining({ search: { from: "index" } }),
    );
  });

  it("hands a module with no `parseSearch` an empty search", async () => {
    const result = await loaderOf({ default: () => null, route: {} })({
      from: "index",
    });

    expect(result.search).toEqual({});
  });

  const contextOf = async (
    hostContext: Record<string, unknown> = context,
  ): Promise<Record<string, unknown>> => {
    const load = vi.fn(() => null);
    const module = { default: () => null, route: { load } };
    const root = createRootRoute();
    const tree = mount(
      root.addChildren([
        createRoute({ getParentRoute: () => root, path: "/" }),
      ]),
      specsOf(page("/page", { component: lazyModule(module) })),
    );
    const container = (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );
    const [mounted] = (container?.children ?? []) as AnyRoute[];
    const loader = mounted.options.loader as (
      args: unknown,
    ) => Promise<unknown>;

    await loader({ context: hostContext, deps: {}, params: {} });

    const [args] = load.mock.calls[0] as unknown as [
      { context: Record<string, unknown> },
    ];

    return args.context;
  };

  /**
   * The host's context is projected rather than forwarded, so a field this host
   * happens to carry does not become public API by accident.
   */
  it("projects the promised context, and does not forward the host's", async () => {
    expect(await contextOf()).toEqual({ locale: "pl", queryClient });
  });

  /**
   * A route that declared neither `requires` nor the `admin` area must not
   * observe `auth` or `adminAccess`, or the narrower authoring types would
   * promise something the runtime does not keep.
   */
  it("omits a session the host never resolved for this route", async () => {
    const projected = await contextOf();

    expect(projected).not.toHaveProperty("auth");
    expect(projected).not.toHaveProperty("adminAccess");
  });

  it("carries the session across when the host resolved one", async () => {
    const auth = { isAuthenticated: true };
    const adminAccess = { session: "admin" };

    expect(await contextOf({ ...context, adminAccess, auth })).toEqual({
      adminAccess,
      auth,
      locale: "pl",
      queryClient,
    });
  });
});

/**
 * The one seam a lazy route module cannot reach: `validateSearch` runs during
 * path matching, before any chunk is fetched. A route gets one by declaring
 * `search` in its plugin's `routes.ts`, which the app imports statically.
 *
 * Asserted on the constructed route's options, the only place the difference is
 * observable.
 */
describe("a route's eager search schema", () => {
  const validateSearch = (input: Record<string, unknown>) => ({
    page: typeof input.page === "number" ? input.page : 1,
  });

  /** The mounted plugin route's own options, whatever the tree around it. */
  const mountedOptions = (
    specs: ReturnType<typeof pluginRouteSpecs>,
  ): Record<string, unknown> => {
    const root = createRootRoute();
    const tree: AnyRoute = withVitNodeRoutes(root.addChildren([]), specs, {
      pageHead,
    });
    const container = (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );
    const [mounted] = (container?.children ?? []) as AnyRoute[];

    // Through `unknown`: a route's options are a deeply generic interface with
    // no index signature, and what this reads is whether one key is on it.
    return mounted.options as unknown as Record<string, unknown>;
  };

  it("reaches the constructed route as `validateSearch`", () => {
    const options = mountedOptions(
      specsOf(
        page("/page", { component: lazyModule(), search: validateSearch }),
      ),
    );

    expect(options.validateSearch).toBe(validateSearch);
  });

  /**
   * No key at all: TanStack reads the option's presence, so `undefined` is not
   * the same.
   */
  it("is absent for a route that declares none", () => {
    const options = mountedOptions(specsOf(pageAt("/page")));

    expect("validateSearch" in options).toBe(false);
  });

  it("belongs to the route that declared it, and to no other", () => {
    const specs = specsOf(
      page("/browse", { component: lazyModule(), search: validateSearch }),
      pageAt("/read"),
    );

    expect(specs.map(spec => spec.validateSearch)).toEqual([
      validateSearch,
      null,
    ]);
  });

  /**
   * `deps` is already the router's own output, so a second pass would let the
   * module disagree with the URL the router built its links from.
   */
  it("passes the router's validated search through the loader", async () => {
    const [spec] = specsOf(
      page("/browse", { component: lazyModule(), search: validateSearch }),
    );
    const root = createRootRoute();
    const tree: AnyRoute = withVitNodeRoutes(root.addChildren([]), [spec], {
      pageHead,
    });
    const container = (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );
    const [mounted] = (container?.children ?? []) as AnyRoute[];
    const loader = mounted.options.loader as (
      args: unknown,
    ) => Promise<{ search: unknown }>;

    await expect(
      loader({
        context: { locale: "en", queryClient: undefined },
        deps: { page: 3 },
        params: {},
      }),
    ).resolves.toEqual({ data: undefined, search: { page: 3 } });
  });
});

/**
 * `head` runs outside the React tree, so `useTranslations` has no provider to
 * read.
 */
describe("a plugin route's head", () => {
  const messages = { "@acme/notes": { home: { title: "Notatki" } } };

  const headOf = async (module: Record<string, unknown>) => {
    const root = createRootRoute();
    const tree = mount(
      root.addChildren([
        createRoute({ getParentRoute: () => root, path: "/" }),
      ]),
      specsOf(
        page("/notes", {
          component: lazyModule(module),
          messages: ["@acme/notes.home"],
        }),
      ),
    );
    const container = (tree.children ?? []).find(
      (child: AnyRoute) => optionsOf(child).id === PLUGIN_ROUTES_ROUTE_ID,
    );
    const [mounted] = (container?.children ?? []) as AnyRoute[];
    const head = mounted.options.head as (
      args: unknown,
    ) => Promise<{ meta?: { content?: string; title?: string }[] }>;

    return await head({
      loaderData: { data: undefined, search: {} },
      match: {
        context: {
          locale: "pl",
          queryClient: {
            query: async () => await Promise.resolve({ messages }),
          },
        },
      },
      params: {},
    });
  };

  it("translates the title through the route's own namespaces", async () => {
    const result = await headOf({
      default: () => null,
      route: {
        head: ({ t }: { t: (key: string) => string }) => ({
          title: t("@acme/notes.home.title"),
        }),
      },
    });

    // The site's own name is appended by `pageHead`, as it is for every route.
    expect(result.meta).toContainEqual({ title: "Notatki - VitNode" });
  });

  it("hands `head` nothing to translate with when it declares no head", async () => {
    expect(await headOf({ default: () => null, route: {} })).toEqual({});
  });
});

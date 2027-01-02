import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { type HtmlLink, linksInHtml, requestPage } from "./links";

/** As much of a plugin's route tree as says where its pages are. */
interface RouteNode {
  children?: readonly RouteNode[];
  kind?: string;
  path?: string;
  requires?: unknown;
}

/** What a plugin shows first, and one of the pages its content has. */
export interface PluginPages {
  /** Such as a topic or an article. `null` when the front page links to none. */
  content: null | string;
  front: string;
}

const REGISTRY = "src/generated/plugin-routes.gen.ts";
/** Written for every app: VitNode's own pages, and those of its features. */
const NO_PLUGINS = new Set(["@vitnode/core", "features"]);

const isAdmin = (path: string): boolean => path.startsWith("/admin");

const depth = (path: string): number => path.split("/").length;

/** The paths of the pages a guest may open, with their `:parameters`. */
export const publicPaths = (routes: readonly RouteNode[]): string[] =>
  routes.flatMap(route => [
    ...(route.kind === "page" &&
    route.path !== undefined &&
    route.requires === undefined &&
    !isAdmin(route.path)
      ? [route.path]
      : []),
    ...(route.requires === undefined ? publicPaths(route.children ?? []) : []),
  ]);

/** The page of a plugin that leads to the others. */
export const frontPageOf = (paths: readonly string[]): string | undefined =>
  paths
    .filter(path => !path.includes(":"))
    .toSorted((a, b) => depth(a) - depth(b))[0];

/**
 * The link to a piece of content: the deepest one that matches a page with a
 * parameter, `/forum/topics/8-hi` rather than `/forum/general`, and of several
 * the one in a heading, a title rather than a category, then the one with the
 * longest text. A category is also linked more often than a title.
 */
export const contentLink = (
  links: readonly HtmlLink[],
  paths: readonly string[],
  origin: URL,
): string | undefined => {
  const fixed = new Set(paths.filter(path => !path.includes(":")));
  const patterns = paths
    .filter(path => path.includes(":"))
    .map(
      path =>
        new RegExp(
          `^${path
            .split("/")
            .map(part =>
              part.startsWith(":")
                ? "[^/]+"
                : part.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            )
            .join("/")}$`,
        ),
    );

  const found = links.flatMap(({ href, isHeading, text }) => {
    const url = URL.parse(href, origin);
    if (url?.origin !== origin.origin) return [];
    const { pathname } = url;

    return !fixed.has(pathname) &&
      patterns.some(pattern => pattern.test(pathname))
      ? [{ isHeading, path: pathname, text }]
      : [];
  });
  const uses = (path: string) =>
    found.filter(link => link.path === path).length;

  return found.toSorted(
    (a, b) =>
      depth(b.path) - depth(a.path) ||
      Number(b.isHeading) - Number(a.isHeading) ||
      b.text.length - a.text.length ||
      uses(a.path) - uses(b.path),
  )[0]?.path;
};

/** The plugins of the app's `vitnode.config.ts`, as its build wrote them down. */
const registeredPlugins = (root: string): string[] => {
  const file = join(root, REGISTRY);
  if (!existsSync(file)) return [];

  return [...readFileSync(file, "utf8").matchAll(/pluginId: ['"]([^'"]+)['"]/g)]
    .map(([, id]) => id)
    .filter(id => !NO_PLUGINS.has(id));
};

const readRoutes = async (root: string, id: string): Promise<RouteNode[]> => {
  try {
    const file = createRequire(join(root, "package.json")).resolve(
      `${id}/routes`,
    );
    const { routes } = (await import(pathToFileURL(file).href)) as {
      routes?: RouteNode[];
    };

    return routes ?? [];
  } catch {
    // A plugin this process can't load is checked by the links to it.
    return [];
  }
};

/** Where the plugins of a running app have their pages, as a guest finds them. */
export const findPluginPages = async (
  root: string,
  origin: URL,
): Promise<PluginPages[]> =>
  (
    await Promise.all(
      registeredPlugins(root).map(async (id): Promise<null | PluginPages> => {
        const paths = publicPaths(await readRoutes(root, id));
        const front = frontPageOf(paths);
        if (front === undefined) return null;
        try {
          const { response } = await requestPage(front, origin, "");

          return {
            content:
              contentLink(linksInHtml(await response.text()), paths, origin) ??
              null,
            front,
          };
        } catch {
          return { content: null, front };
        }
      }),
    )
  ).filter(pages => pages !== null);

import type { Plugin, Rolldown } from "vite";

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const PACKAGE_NAME = "@vitnode/core";

/**
 * Every package the components import in the browser. Vite doesn't discover the
 * imports of a package inside `node_modules`: one that is missing here is served
 * file by file, and the first CommonJS file under it stops the page from
 * hydrating in an app installed from npm.
 */
export const VITNODE_CLIENT_DEPENDENCIES = [
  "@base-ui/react",
  "@base-ui/react/accordion",
  "@base-ui/react/alert-dialog",
  "@base-ui/react/avatar",
  "@base-ui/react/button",
  "@base-ui/react/checkbox",
  "@base-ui/react/collapsible",
  "@base-ui/react/combobox",
  "@base-ui/react/context-menu",
  "@base-ui/react/csp-provider",
  "@base-ui/react/dialog",
  "@base-ui/react/direction-provider",
  "@base-ui/react/drawer",
  "@base-ui/react/input",
  "@base-ui/react/menu",
  "@base-ui/react/menubar",
  "@base-ui/react/merge-props",
  "@base-ui/react/navigation-menu",
  "@base-ui/react/number-field",
  "@base-ui/react/popover",
  "@base-ui/react/preview-card",
  "@base-ui/react/progress",
  "@base-ui/react/radio",
  "@base-ui/react/radio-group",
  "@base-ui/react/scroll-area",
  "@base-ui/react/select",
  "@base-ui/react/separator",
  "@base-ui/react/slider",
  "@base-ui/react/switch",
  "@base-ui/react/tabs",
  "@base-ui/react/toggle",
  "@base-ui/react/toggle-group",
  "@base-ui/react/tooltip",
  "@base-ui/react/use-render",
  "@dnd-kit/core",
  "@dnd-kit/modifiers",
  "@dnd-kit/sortable",
  "@dnd-kit/utilities",
  "@ferrucc-io/emoji-picker",
  "@phosphor-icons/react/ssr",
  "@simplewebauthn/browser",
  "@tanstack/charts",
  "@tanstack/charts/crosshair",
  "@tanstack/charts/d3/shape",
  "@tanstack/charts/mark/decorative",
  "@tanstack/charts/motion",
  "@tanstack/charts/react/tooltip",
  "@tanstack/charts/scales/band",
  "@tanstack/charts/scales/linear",
  "@tanstack/charts/scales/point",
  "@tanstack/charts/tooltip",
  "@tanstack/charts/tooltip/portal",
  "@tanstack/react-form",
  "@tanstack/react-query",
  "@tanstack/react-virtual",
  "@tiptap/extension-audio",
  "@tiptap/extension-code-block",
  "@tiptap/extension-collaboration",
  "@tiptap/extension-collaboration-caret",
  "@tiptap/extension-drag-handle-react",
  "@tiptap/extension-emoji",
  "@tiptap/extension-list",
  "@tiptap/extension-mention",
  "@tiptap/extension-table",
  "@tiptap/extension-text-align",
  "@tiptap/extension-text-style",
  "@tiptap/extension-typography",
  "@tiptap/extension-youtube",
  "@tiptap/extensions",
  "@tiptap/pm/model",
  "@tiptap/pm/state",
  "@tiptap/pm/view",
  "@tiptap/react",
  "@tiptap/starter-kit",
  "class-variance-authority",
  "cmdk",
  "cn",
  "d3-shape",
  "embla-carousel-react",
  "input-otp",
  "is-emoji-supported",
  "motion",
  "motion/react",
  "motion/react-m",
  "react-day-picker",
  "react-resizable-panels",
  "sanitize-html",
  "semver/functions/parse.js",
  "semver/functions/prerelease.js",
  "sonner",
  "uqr",
  "use-debounce",
  "use-intl",
  "y-protocols/awareness",
  "yjs",
  "zod",
] as const;

const ROUTER_PACKAGE_NAME = "@tanstack/react-router";

const TANSTACK_ROUTER_DEPENDENCIES = [
  [ROUTER_PACKAGE_NAME, "@tanstack/router-core"],
  [ROUTER_PACKAGE_NAME, "@tanstack/router-core/isServer"],
  [ROUTER_PACKAGE_NAME, "@tanstack/router-core/ssr/client"],
  [`${ROUTER_PACKAGE_NAME} > @tanstack/router-core`, "seroval"],
] as const satisfies readonly (readonly [string, string])[];

const packageNameOf = (specifier: string): string => {
  const segments = specifier.split("/");

  return specifier.startsWith("@")
    ? segments.slice(0, 2).join("/")
    : segments[0];
};

const isReachableFrom = (root: string, packageName: string): boolean => {
  for (let directory = root; ; directory = dirname(directory)) {
    if (existsSync(join(directory, "node_modules", packageName))) return true;
    if (dirname(directory) === directory) return false;
  }
};

const includeThrough = (
  root: string,
  owner: string,
  specifier: string,
): string =>
  isReachableFrom(root, packageNameOf(specifier))
    ? specifier
    : `${owner} > ${specifier}`;

export const vitNodeClientDepsInclude = (root: string): string[] =>
  VITNODE_CLIENT_DEPENDENCIES.map(specifier =>
    includeThrough(root, PACKAGE_NAME, specifier),
  );

export const tanStackRouterDepsInclude = (root: string): string[] =>
  TANSTACK_ROUTER_DEPENDENCIES.map(([owner, specifier]) =>
    includeThrough(root, owner, specifier),
  );

const POSTCSS_BROWSER_EMPTY_IMPORTS = /^(?:fs|path|source-map-js|url)$/;
const POSTCSS_IMPORTER = /[\\/]node_modules[\\/]postcss[\\/]/;
const EMPTY_MODULE_PREFIX = "\0vitnode:browser-empty:";

export const postcssBrowserEmptyImports = (): Rolldown.Plugin => ({
  load: {
    filter: { id: new RegExp(`^${EMPTY_MODULE_PREFIX}`) },
    handler: () => "module.exports = {};",
  },
  name: "vitnode:postcss-browser-empty-imports",
  resolveId: {
    filter: { id: POSTCSS_BROWSER_EMPTY_IMPORTS },
    handler: (id, importer) =>
      importer && POSTCSS_IMPORTER.test(importer)
        ? `${EMPTY_MODULE_PREFIX}${id}`
        : null,
  },
});

/**
 * In `vite dev`, pre-bundles the browser dependencies VitNode's components
 * import, so the first page load does not trigger a dependency re-optimization
 * and a full reload.
 */
export const vitNodeOptimizeDeps = (): Plugin => ({
  apply: "serve",
  config: userConfig => {
    const root = userConfig.root ?? process.cwd();

    return {
      environments: {
        client: {
          optimizeDeps: {
            rolldownOptions: { plugins: [postcssBrowserEmptyImports()] },
          },
        },
      },
      optimizeDeps: {
        include: [
          // Let Vite discover heavy editor, chart and admin dependencies on
          // demand in small workspaces. A first visit may trigger a reload.
          ...(process.env.VITNODE_DEV_PREBUNDLE === "minimal"
            ? ["@tanstack/react-query", "use-intl", "zod"].map(specifier =>
                includeThrough(root, PACKAGE_NAME, specifier),
              )
            : vitNodeClientDepsInclude(root)),
          ...tanStackRouterDepsInclude(root),
        ],
      },
    };
  },
  name: "vitnode:optimize-deps",
});

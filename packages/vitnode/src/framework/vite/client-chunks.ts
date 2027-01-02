import type { Plugin } from "vite";

/** A package folder in `node_modules`, under any package manager's layout. */
const packages = (names: string) =>
  new RegExp(`[\\\\/]node_modules[\\\\/](?:${names})[\\\\/]`);

const core = (subpath: string) =>
  new RegExp(
    String.raw`[\\/](?:@vitnode[\\/]core|packages[\\/]vitnode)[\\/]dist[\\/]src[\\/]${subpath}`,
  );

// Phosphor ships each SSR component and its path definitions separately.
// Match both halves of a glyph, excluding the barrel and VitNode's picker.
const ICON_MODULE =
  /[\\/]node_modules[\\/]@phosphor-icons[\\/]react[\\/]dist[\\/](?:(?:ssr|defs)[\\/]([A-Z]\w*)|lib[\\/]SSRBase)\.es\.js$/;

const SHARED_LIB =
  /[\\/](?:(?:@vitnode[\\/]core|packages[\\/]vitnode)[\\/]dist[\\/]src[\\/]lib|(?:@vitnode|packages)[\\/]api[\\/]dist[\\/]src)[\\/]/;

const CLIENT_CHUNK_GROUPS = [
  { name: "react", test: packages("react|react-dom|scheduler") },
  // The router needs the search parsers and message namespaces to match
  // a URL. Keep the route loaders and actual translations out of this group.
  {
    name: "route-search",
    test: core(
      String.raw`tanstack[\\/](?:[\w-]+[\\/])+(?:(?:[\w-]+-)?route-search|namespaces)\.js$`,
    ),
  },
  { name: "route-pending", test: core(String.raw`tanstack[\\/]pending[\\/]`) },
  {
    name: "route-locale",
    test: core(String.raw`(?:tanstack|lib)[\\/]i18n[\\/]`),
  },
  // Without `prosemirror-tables`, which only an editor with tables loads.
  {
    name: "prosemirror",
    test: packages(
      "prosemirror-(?!tables[\\\\/])[^\\\\/]+|orderedmap|rope-sequence|w3c-keyname",
    ),
  },
  {
    name: "tiptap",
    test: packages("@tiptap[\\\\/](?:core|pm|suggestion)"),
  },
  { name: "editor-emoji", test: packages("@tiptap[\\\\/]extension-emoji") },
  { name: "floating-ui", test: packages("@floating-ui") },
  // Group only the icons and primitives the static entry actually uses.
  // Shared utility directories also contain form and listbox code used only
  // by lazy screens. Keep those dependencies with their consumers.
  { name: "base-ui", tags: ["$initial" as const], test: packages("@base-ui") },
  {
    name: "shared-icons",
    tags: ["$initial" as const],
    test: ICON_MODULE,
  },
  {
    name: "shared-ui",
    tags: ["$initial" as const],
    test: core(String.raw`components[\\/]ui[\\/]`),
  },
  // The same tiny helpers back both the shell and deferred UI. Keep their
  // initial subset together so lazy surfaces don't create extra requests.
  // They read constants from `@vitnode/api`, which has to come along: left to
  // itself, one can land in a chunk that imports this one, and the page then
  // calls a helper before it exists.
  {
    name: "shared-lib",
    tags: ["$initial" as const],
    test: SHARED_LIB,
  },
  { name: "reader-icons", minShareCount: 12, test: ICON_MODULE },
  {
    name: "base-controls",
    test: packages(
      String.raw`@base-ui[\\/]react[\\/](?:floating-ui-react|internals|utils(?![\\/]useSwipeDismiss\.)|field[\\/]control)`,
    ),
  },
  {
    // Dialog, alert dialog and drawer share the same root, portal and
    // focus primitives. Avoid a separate request per part on first open.
    name: "base-dialog",
    test: packages(String.raw`@base-ui[\\/]react[\\/]dialog`),
  },
  {
    name: "base-menu",
    test: packages(String.raw`@base-ui[\\/]react[\\/]menu`),
  },
  // Keep the shared handle separate from the profile links and their popup.
  {
    name: "profile-links",
    test: core(
      String.raw`components[\\/](?:user-format|user-preview(?:-popup|-skeleton)?|ui[\\/]hover-card)\.js$`,
    ),
  },
  {
    name: "user-label",
    test: core(
      String.raw`components[\\/]user-(?:label|preview-provider|preview-context)\.js$`,
    ),
  },
  { name: "query-core", test: packages("@tanstack[\\\\/]query-core") },
  { name: "react-query", test: packages("@tanstack[\\\\/]react-query") },
  { name: "router-core", test: packages("@tanstack[\\\\/]router-core") },
  { name: "react-router", test: packages("@tanstack[\\\\/]react-router") },
];

// These are rendered by the site shell, including its mobile and error states.
// Keep their icons together even when each has only one consumer.
const SHELL_ICONS =
  /[\\/](?:confirm-action-alert-dialog|mobile-nav-bar|mobile-user-menu|theme-options|error-content|sonner)\.[jt]sx?$/;

const ICON_IMPORT =
  /\bimport\s*\{([^{}]*)\}\s*from\s*["']@phosphor-icons\/react\/ssr["']/g;

/**
 * Track named SSR exports for custom chunk rules. VitNode's default build
 * uses Rolldown's initial module tags instead of scanning code.
 */
export const createSharedIcons = () => {
  const sources = new Map<string, Set<string>>();
  const shell = new Set<string>();

  return {
    add: (code: string, id: string) => {
      // Admin tools and the editor often reuse the same icons. Those imports
      // alone should never promote an icon to the public entry.
      if (/[\\/](?:admin|editor)[\\/]/.test(id)) return;
      const inShell = SHELL_ICONS.test(id);
      for (const [, bindings] of code.matchAll(ICON_IMPORT)) {
        for (const binding of bindings.split(",")) {
          const exported = /^\s*([A-Z]\w*)\b/.exec(binding)?.[1];
          if (!exported) continue;
          const name = exported.replace(/Icon$/, "");
          if (inShell) shell.add(name);
          const consumers = sources.get(name) ?? new Set<string>();
          consumers.add(id);
          sources.set(name, consumers);
        }
      }
    },
    test: (id: string) => {
      const file = ICON_MODULE.exec(id)?.[1];
      return !!file && (shell.has(file) || (sources.get(file)?.size ?? 0) >= 3);
    },
  };
};

/**
 * Group shared client libraries without recursively pulling dependencies
 * from lazy editors into ordinary reader pages.
 */
export const vitNodeClientChunks = (): Plugin => ({
  apply: "build",
  config: () => ({
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: CLIENT_CHUNK_GROUPS,
                includeDependenciesRecursively: false,
              },
            },
          },
        },
      },
    },
  }),
  name: "vitnode:client-chunks",
});

import type { Plugin } from "vite";

/** A package folder in `node_modules`, under any package manager's layout. */
const packages = (names: string) =>
  new RegExp(`[\\\\/]node_modules[\\\\/](?:${names})[\\\\/]`);

const CLIENT_CHUNK_GROUPS = [
  { name: "react", test: packages("react|react-dom|scheduler") },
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
  { name: "base-ui", test: packages("@base-ui") },
  { name: "motion-dom", test: packages("motion-dom") },
  { name: "motion-utils", test: packages("motion-utils") },
  { name: "framer-motion", test: packages("framer-motion") },
  { name: "query-core", test: packages("@tanstack[\\\\/]query-core") },
  { name: "react-query", test: packages("@tanstack[\\\\/]react-query") },
  { name: "router-core", test: packages("@tanstack[\\\\/]router-core") },
  { name: "react-router", test: packages("@tanstack[\\\\/]react-router") },
];

const ICON_MODULE =
  /[\\/]lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/]([\w-]+)\.m?js$/;
const ICON_IMPORT = /\bimport\s*\{([^{}]*)\}\s*from\s*["']lucide-react["']/g;

/**
 * Lucide's barrel references every icon, so the module graph alone makes
 * even picker-only icons look popular. Count named imports in client modules
 * instead. This is a grouping hint only. Unknown aliases stay separate.
 */
export const createSharedIcons = () => {
  const sources = new Map<string, Set<string>>();

  return {
    add: (code: string, id: string) => {
      for (const [, bindings] of code.matchAll(ICON_IMPORT)) {
        for (const binding of bindings.split(",")) {
          const name = binding.trim().split(/\s/)[0];
          if (!name || name === "type") continue;
          const key = name.replace(/Icon$/, "").toLowerCase();
          const consumers = sources.get(key) ?? new Set<string>();
          consumers.add(id);
          sources.set(key, consumers);
        }
      }
    },
    test: (id: string) => {
      const file = ICON_MODULE.exec(id)?.[1];
      if (!file) return false;

      return (sources.get(file.replaceAll("-", ""))?.size ?? 0) >= 3;
    },
  };
};

/**
 * Group shared client libraries and frequently imported icons per build.
 * Keep dependencies outside their groups. Otherwise the editor takes the
 * positioning utilities that ordinary buttons use, forcing read-only pages
 * to download Tiptap and ProseMirror.
 */
export const vitNodeClientChunks = (): Plugin => {
  const icons = createSharedIcons();

  return {
    apply: "build",
    config: () => ({
      environments: {
        client: {
          build: {
            rolldownOptions: {
              output: {
                codeSplitting: {
                  groups: [
                    ...CLIENT_CHUNK_GROUPS,
                    { name: "shared-icons", test: icons.test },
                  ],
                  includeDependenciesRecursively: false,
                },
              },
            },
          },
        },
      },
    }),
    name: "vitnode:client-chunks",
    transform: {
      filter: { code: /from\s*["']lucide-react["']/ },
      handler(code, id) {
        if (this.environment.name === "client") icons.add(code, id);
      },
    },
  };
};

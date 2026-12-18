import type { NitroModule } from "nitro/types";

import path from "node:path";
import { fileURLToPath } from "node:url";

import { iconAliases } from "../../lib/icon-aliases";

/** Store each SVG once. Parse only the icons actually rendered by this isolate. */
export const workerIconSource = async () => {
  const { default: imports } =
    await import("lucide-react/dynamicIconImports.mjs");
  const names = Object.keys(imports);
  const icons = await Promise.all(
    Object.values(imports).map(async load => (await load()).__iconData),
  );
  const indices = new Map<(typeof icons)[number], number>();
  const data: string[] = [];
  const byName = names.map((name, i) => {
    const icon = icons[i];
    if (!indices.has(icon)) {
      indices.set(icon, data.length);
      data.push(JSON.stringify(icon));
    }
    return [name, indices.get(icon)] as const;
  });
  const index = Object.fromEntries(iconAliases(Object.fromEntries(byName)));
  return `
    const index = ${JSON.stringify(index)};
    const data = ${JSON.stringify(data)};
    const cache = [];
    export function read(name) {
      if (!Object.hasOwn(index, name)) return;
      const i = index[name];
      return cache[i] ??= JSON.parse(data[i]);
    }
    export const iconNames = () => Object.keys(index).slice(0, ${names.length});
    export const load = async name => read(name);
    export const prepare = async () => read;
  `;
};

// Keep the picker lazy on Workers as well. Importing the React barrel's
// "icons" alongside our data would put a second copy of every SVG in the Worker.
const workerPicker = async () => {
  const { icons } = await import("lucide-react");
  return `
    import { createLucideIcon } from "lucide-react";
    import { componentNameToIconName } from "@vitnode/api/lib/emoji-icon";
    import { read } from "./icon-source.js";
    export const icons = Object.fromEntries(${JSON.stringify(Object.keys(icons))}.map(name => [
        name, createLucideIcon(read(componentNameToIconName(name)))
    ]));
  `;
};

const ICON_LOADERS =
  /[\\/]lucide-react[\\/]dist[\\/]esm[\\/]dynamicIconImports\.mjs$/;
const ICON_IMPORT = /import\((["'])\.\/icons\/([^"']+)\1\)/g;
const ICONS_MODULE = "\0vitnode:lucide-icons:";
const GROUP_SIZE = 64;

/** Group aliases with their icon and keep the original module namespace. */
export const groupIconImports = (code: string, directory: string) => {
  const indexes = new Map<string, number>();
  const groups = new Map<string, string[]>();

  const grouped = code.replace(
    ICON_IMPORT,
    (_match, _quote: string, file: string) => {
      const index = indexes.get(file) ?? indexes.size;
      const group = Math.floor(index / GROUP_SIZE);
      const id = ICONS_MODULE + String(group);
      if (!indexes.has(file)) {
        indexes.set(file, index);
        const exports = groups.get(id) ?? [];
        exports.push(
          `export * as icon${index} from ${JSON.stringify(path.join(directory, file))};`,
        );
        groups.set(id, exports);
      }
      return `loadGroup${group}().then(icons => icons.icon${index})`;
    },
  );

  if (!groups.size) return { code, groups };
  // Other consumers of Lucide’s public module still need the React components.
  const loaders = Array.from(
    groups.keys(),
    (id, index) =>
      `let group${index}; const loadGroup${index} = () => group${index} ??= import(${JSON.stringify(id)});`,
  );

  return { code: [...loaders, grouped].join("\n"), groups };
};

/**
 * Keep the Worker below the module limit without making the first dynamic
 * icon evaluate all of Lucide. Browser imports are left untouched.
 */
export const workerIconsNitroModule: NitroModule = {
  name: "vitnode:worker-icons",
  setup: nitro => {
    nitro.hooks.hook("build:config", (_nitro, { rollup, rolldown }) => {
      const config = rollup ?? rolldown;
      if (!config) return;

      const source = fileURLToPath(
        import.meta.resolve("@vitnode/core/components/ui/icon-source"),
      );
      const picker = fileURLToPath(
        import.meta.resolve("@vitnode/core/components/ui/icon-components"),
      );
      let groups = new Map<string, string[]>();
      // With the full picker out of the graph, Nitro would otherwise emit
      // hundreds of tiny chunks for ordinary named icons. Leave third-party
      // dynamic imports in their lazy groups if the app still uses them.
      const splitting = rolldown?.output?.codeSplitting;
      if (typeof splitting === "object") {
        splitting.groups?.unshift({
          name: "lucide-icons",
          includeDependenciesRecursively: false,
          test: (id: string) =>
            !groups.size &&
            /[\\/]lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/]/.test(id),
        });
      }
      const plugin = {
        load: (id: string): null | Promise<string> | string => {
          if (id.endsWith("icon-source.js") && path.normalize(id) === source)
            return workerIconSource();
          if (
            id.endsWith("icon-components.js") &&
            path.normalize(id) === picker
          )
            return workerPicker();
          return groups.get(id)?.join("\n") ?? null;
        },
        name: "vitnode:worker-icons",
        resolveId: (id: string) => (groups.has(id) ? id : null),
        transform: (code: string, id: string) => {
          if (!ICON_LOADERS.test(id)) return null;
          const grouped = groupIconImports(
            code,
            path.join(path.dirname(id), "icons"),
          );
          groups = grouped.groups;
          return { code: grouped.code, map: null };
        },
      };
      config.plugins = [plugin, config.plugins];
    });
  },
};

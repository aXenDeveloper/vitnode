import type { NitroModule } from "nitro/types";

import path from "node:path";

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
      const id = ICONS_MODULE + String(Math.floor(index / GROUP_SIZE));
      if (!indexes.has(file)) {
        indexes.set(file, index);
        const exports = groups.get(id) ?? [];
        exports.push(
          `export * as icon${index} from ${JSON.stringify(path.join(directory, file))};`,
        );
        groups.set(id, exports);
      }
      return `import(${JSON.stringify(id)}).then(icons => icons.icon${index})`;
    },
  );

  return { code: grouped, groups };
};

/**
 * Keep the Worker below the module limit without making the first dynamic
 * icon evaluate all of Lucide. Browser imports are left untouched.
 */
export const workerIconsNitroModule: NitroModule = {
  name: "vitnode:worker-icons",
  setup: nitro => {
    nitro.hooks.hook("rollup:before", (_nitro, config) => {
      let groups = new Map<string, string[]>();
      const plugin = {
        load: (id: string) => groups.get(id)?.join("\n") ?? null,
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

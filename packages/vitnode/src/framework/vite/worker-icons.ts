import type { NitroModule } from "nitro/types";

import path from "node:path";

const ICON_LOADERS =
  /[\\/]lucide-react[\\/]dist[\\/]esm[\\/]dynamicIconImports\.mjs$/;
const ICON_IMPORT = /import\((["'])\.\/icons\/([^"']+)\1\)/g;
const ICONS_MODULE = "\0vitnode:lucide-icons";

const groupIconImports = (code: string): { code: string; files: string[] } => {
  const files: string[] = [];
  const exportNames = new Map<string, string>();

  const grouped = code.replace(
    ICON_IMPORT,
    (_match, _quote: string, file: string) => {
      let exportName = exportNames.get(file);
      if (exportName === undefined) {
        exportName = `icon${files.length}`;
        exportNames.set(file, exportName);
        files.push(file);
      }

      return `import(${JSON.stringify(ICONS_MODULE)}).then(icons => icons.${exportName})`;
    },
  );

  return { code: grouped, files };
};

/**
 * Puts the icons that Lucide loads by name in one server module instead of two
 * per icon. Those were about 4,400 modules, and Cloudflare refuses a Worker
 * with more than 4,999 ("multipart: message too large"). The browser build
 * keeps one file per icon.
 */
export const workerIconsNitroModule: NitroModule = {
  name: "vitnode:worker-icons",
  setup: nitro => {
    let iconsDirectory = "";
    let iconFiles: string[] = [];

    nitro.hooks.hook("rollup:before", (_nitro, config) => {
      const plugin = {
        load: (id: string) =>
          id === ICONS_MODULE
            ? iconFiles
                .map(
                  (file, index) =>
                    `export * as icon${index} from ${JSON.stringify(path.join(iconsDirectory, file))};`,
                )
                .join("\n")
            : null,
        name: "vitnode:worker-icons",
        resolveId: (id: string) => (id === ICONS_MODULE ? id : null),
        transform: (code: string, id: string) => {
          if (!ICON_LOADERS.test(id)) return null;
          const grouped = groupIconImports(code);
          iconsDirectory = path.join(path.dirname(id), "icons");
          iconFiles = grouped.files;

          return { code: grouped.code, map: null };
        },
      };
      config.plugins = [plugin, config.plugins];
    });
  },
};

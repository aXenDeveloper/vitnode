import { createJiti } from "jiti";
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import type {
  AppMessagesMap,
  VitNodeI18nConfig,
} from "../src/lib/i18n/types.js";
import type { VitNodeApiConfig } from "../src/vitnode.config.js";

import { ConfigError } from "./cli/errors.js";

type ConfigName = "api.config" | "config" | "server.config";

/**
 * What the CLI reads from an app's frontend `vitnode.config.ts`. The full type
 * (`VitNodeConfig`) belongs to `@vitnode/core`, which an API-only project does
 * not install; any value `buildConfig` returns satisfies this view.
 */
export interface FrontendConfigView {
  i18n?: Partial<VitNodeI18nConfig>;
  plugins?: readonly { pluginId: string }[];
}

/** What the CLI reads from an app's `vitnode.server.config.ts`. */
export interface ServerConfigView {
  messages?: AppMessagesMap;
}

type ConfigType<T extends ConfigName> = T extends "config"
  ? FrontendConfigView
  : T extends "server.config"
    ? ServerConfigView
    : VitNodeApiConfig;

/**
 * The export each config file is read through - `vitnode.<type>.config.ts` is
 * only half the convention, the named export is the other half.
 */
const CONFIG_EXPORTS: Record<ConfigName, string> = {
  "api.config": "vitNodeApiConfig",
  config: "vitNodeConfig",
  "server.config": "vitNodeServerConfig",
};

export const findConfigFile = (
  baseDir: string,
  filename: string,
  maxDepth = 4,
): null | string => {
  const searchRecursively = (dir: string, depth: number): null | string => {
    if (depth > maxDepth) return null;

    try {
      const configPath = join(dir, "src", filename);
      if (existsSync(configPath)) {
        return configPath;
      }

      if (depth === maxDepth) return null;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const { name } = entry;
        if (
          name.startsWith(".") ||
          ["build", "dist", "node_modules", "out"].includes(name)
        )
          continue;
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const itemPath = join(dir, name);
        try {
          if (entry.isDirectory() || statSync(itemPath).isDirectory()) {
            const found = searchRecursively(itemPath, depth + 1);
            if (found) return found;
          }
        } catch {
          // A broken symlink: skip it, the config can be elsewhere.
        }
      }
    } catch {
      // An unreadable folder: skip it, the config can be elsewhere.
    }

    return null;
  };

  return searchRecursively(baseDir, 0);
};

/**
 * Loads an app's VitNode config. With `optional`, an app that has no such file
 * gives `null`.
 *
 * @throws ConfigError when the file is missing and not `optional`, or exists
 * but cannot be loaded.
 */
export async function getConfig<T extends ConfigName = "config">(args: {
  baseDir?: string;
  optional: true;
  type?: T;
}): Promise<ConfigType<T> | null>;
export async function getConfig<T extends ConfigName = "config">(args?: {
  baseDir?: string;
  optional?: false;
  type?: T;
}): Promise<ConfigType<T>>;
export async function getConfig<T extends ConfigName = "config">({
  baseDir,
  type = "config" as T,
  optional = false,
}: {
  baseDir?: string;
  optional?: boolean;
  type?: T;
} = {}): Promise<ConfigType<T> | null> {
  // Defaults to the current app; callers pass `baseDir` to search elsewhere,
  // e.g. one directory up to reach a sibling app's config in a monorepo.
  const cwd = baseDir ?? process.cwd();
  const filename = `vitnode.${type}.ts`;
  const configPath = findConfigFile(cwd, filename);

  if (!configPath) {
    if (optional) return null;
    throw new ConfigError(`Config file not found: src/${filename}`, {
      details: [
        `Searched recursively in ${cwd} (excluding node_modules, .*, dist, build, out).`,
      ],
    });
  }

  try {
    const configVarName = CONFIG_EXPORTS[type];

    const jiti = createJiti(import.meta.url, {
      alias: { "@/": `${dirname(configPath)}/` },
      interopDefault: true,
    });

    // oxlint-disable-next-line typescript/no-explicit-any
    const loaded = (await jiti.import(configPath)) as any;
    const config = loaded[configVarName];

    if (!config) {
      throw new ConfigError(
        `Export "${configVarName}" not found in ${configPath}`,
      );
    }

    return config as ConfigType<T>;
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError(`Failed to load ${configPath}`, {
      cause: error,
      details: [error instanceof Error ? error.message : String(error)],
    });
  }
}

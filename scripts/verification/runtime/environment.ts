import {
  accessSync,
  constants,
  mkdirSync,
  realpathSync,
  symlinkSync,
} from "node:fs";
import { delimiter, isAbsolute, join, relative } from "node:path";

const PASSED_THROUGH = ["LANG", "LC_ALL", "TZ"];
const TOOLS = ["node", "npm", "npx", "bun", "bunx", "pnpm"];

const isInside = (parent: string, path: string): boolean => {
  const rest = relative(parent, path);

  return rest === "" || (!rest.startsWith("..") && !isAbsolute(rest));
};

const findIn = (directories: string[], tool: string): string | undefined =>
  directories
    .map(directory => join(directory, tool))
    .find(path => {
      try {
        accessSync(path, constants.X_OK);

        return true;
      } catch {
        return false;
      }
    });

/**
 * PATH without what `bun run` and `npm run` put in front of it: the
 * `node_modules/.bin` of the checkout and of the folders above it, and Bun's
 * temporary `node` shim. A tool that only lived there is linked into
 * `<home>/bin`, so removing the entry never removes Bun itself.
 */
const customerPath = (home: string, checkoutRoot: string): string => {
  const all = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute);
  const kept = all.filter(
    entry =>
      !isInside(checkoutRoot, entry) &&
      !(
        entry.endsWith(join("node_modules", ".bin")) &&
        isInside(join(entry, "..", ".."), checkoutRoot)
      ) &&
      !/[\\/]bun-node-[^\\/]*$/.test(entry),
  );

  const shims = join(home, "bin");
  let linked = false;
  for (const tool of TOOLS) {
    if (findIn(kept, tool)) continue;
    const source = findIn(all, tool);
    if (!source) continue;
    mkdirSync(shims, { recursive: true });
    try {
      symlinkSync(realpathSync(source), join(shims, tool));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    linked = true;
  }

  return [...(linked ? [shims] : []), ...kept].join(delimiter);
};

/**
 * The whole environment a generated project runs with: an allowlist, never a
 * copy of the developer's shell. Tokens, `POSTGRES_URL`, proxies and
 * `NODE_OPTIONS` stay out, and every per-user folder (`~/.npmrc`, the Bun and
 * npm caches) moves into the run's own `home`.
 *
 * `CI` is left out on purpose: package managers change their defaults with it,
 * and a run has to act the same on a laptop and in GitHub Actions.
 */
export const customerEnvironment = ({
  checkoutRoot,
  extra = {},
  home,
  temp,
}: {
  checkoutRoot: string;
  extra?: Record<string, string>;
  home: string;
  temp: string;
}): Record<string, string> => {
  mkdirSync(home, { recursive: true });
  mkdirSync(temp, { recursive: true });
  const env: Record<string, string> = {};
  for (const name of PASSED_THROUGH) {
    const value = process.env[name];
    if (value) env[name] = value;
  }

  return {
    ...env,
    DO_NOT_TRACK: "1",
    HOME: home,
    NO_COLOR: "1",
    NO_UPDATE_NOTIFIER: "1",
    PATH: customerPath(home, checkoutRoot),
    TMPDIR: temp,
    TURBO_DAEMON: "false",
    TURBO_NO_UPDATE_NOTIFIER: "1",
    TURBO_TELEMETRY_DISABLED: "1",
    // Turbo's full-screen UI has no terminal to draw on here.
    TURBO_UI: "false",
    XDG_CACHE_HOME: join(home, ".cache"),
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
    ...extra,
  };
};

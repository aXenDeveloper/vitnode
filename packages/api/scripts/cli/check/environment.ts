import { parse } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";

import type { Env } from "../context";

/** What a new terminal has before anybody exports anything in it. */
const SHELL_VARIABLES = new Set([
  "ALL_PROXY",
  "APPDATA",
  "COMSPEC",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "LANG",
  "LOCALAPPDATA",
  "LOGNAME",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
  "PATH",
  "PATHEXT",
  "PROGRAMDATA",
  "PROGRAMFILES",
  "PROGRAMFILES(X86)",
  "SHELL",
  "SSL_CERT_DIR",
  "SSL_CERT_FILE",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "TERM",
  "TMP",
  "TMPDIR",
  "USER",
  "USERNAME",
  "USERPROFILE",
  "WINDIR",
]);

/** Folders `bun run` and `npx` put in front of the PATH for one command. */
const isScriptPath = (folder: string): boolean => {
  const path = folder.replaceAll("\\", "/");

  return (
    /\/node_modules\/\.bin\/?$/.test(path) ||
    /\/bun-node-[^/]*\/?$/.test(path) ||
    path.includes("/node-gyp-bin")
  );
};

/**
 * The environment of a fresh shell, so an app that only works thanks to a
 * variable exported in this one fails here and not on somebody else's computer.
 */
export const freshShellEnv = (env: Env): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) => {
      const key = name.toUpperCase();
      if (value === undefined || !SHELL_VARIABLES.has(key)) return [];

      return [
        [
          name,
          key === "PATH"
            ? value
                .split(delimiter)
                .filter(folder => !isScriptPath(folder))
                .join(delimiter)
            : value,
        ],
      ];
    }),
  );

/** The variables of the app's own `.env`, without those of the shell. */
export const readEnvFile = (root: string): Env => {
  const file = join(root, ".env");

  return existsSync(file) ? parse(readFileSync(file)) : {};
};

const LOOPBACK = new Set(["127.0.0.1", "[::1]", "localhost"]);

export const isLocalUrl = (url: URL): boolean => LOOPBACK.has(url.hostname);

/** Where the app answers on this computer, whatever its public address is. */
export const localOrigin = (webUrl: string | undefined, port: number): URL => {
  const url = webUrl === undefined ? null : URL.parse(webUrl);
  const host = url && isLocalUrl(url) ? url.hostname : "localhost";

  return new URL(`http://${host}:${String(port)}`);
};

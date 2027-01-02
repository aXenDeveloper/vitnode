import type { Env } from "../context";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]", "localhost"]);

const portFlag = (argv: readonly string[]): string | undefined => {
  const index = argv.findIndex(
    arg => arg === "--port" || arg.startsWith("--port="),
  );
  if (index === -1) return undefined;

  return argv[index] === "--port"
    ? argv[index + 1]
    : argv[index].slice("--port=".length);
};

/**
 * The `VITNODE_WEB_URL` an app run on another port needs, or `undefined` to
 * keep the current one.
 *
 * The API accepts forms only from `VITNODE_WEB_URL`. With `PORT=4000 vitnode
 * start` and an `.env` that still says `http://localhost:3000`, every sign-in
 * would be refused, so a loopback URL from `.env` follows a port given in the
 * shell or with `--port`. A public URL, or any URL set in the shell, is kept.
 */
export const localWebUrl = ({
  argv,
  env,
  shell,
}: {
  argv: readonly string[];
  /** The environment with `.env` loaded. */
  env: Env;
  /** The environment as the shell passed it, before `.env`. */
  shell: Env;
}): string | undefined => {
  const port = portFlag(argv) ?? shell.PORT;
  if (!port || !/^\d+$/.test(port) || shell.VITNODE_WEB_URL !== undefined) {
    return undefined;
  }
  const url = URL.parse(env.VITNODE_WEB_URL ?? "http://localhost");
  if (!url || !LOOPBACK_HOSTS.has(url.hostname)) return undefined;
  // Only the port changes: `127.0.0.1` and `localhost` are different origins.
  url.port = port;

  return url.origin;
};

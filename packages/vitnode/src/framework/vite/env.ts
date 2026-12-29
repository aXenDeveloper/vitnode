import type { Plugin } from "vite";

import { loadEnv } from "vite";

import type { VitNodeWebSocketOption } from "./websocket";

const CLIENT_ENV_KEYS = ["VITNODE_API_URL", "VITNODE_WEB_URL"] as const;

export interface VitNodeEnvOptions {
  /**
   * More environment variables to expose to the browser as
   * `process.env.NAME`, besides `VITNODE_API_URL` and `VITNODE_WEB_URL`. Their
   * values end up in the client bundle - never list a secret.
   */
  clientEnv?: readonly string[];
  /**
   * Whether this app serves `/api/ws` itself - an app that embeds the API.
   * Mounts VitNode's Nitro WebSocket route and turns on the browser's
   * WebSocket connection, which an app with an embedded API otherwise skips.
   * The embedded API still needs its `/ws` handshake route. An app talking to a
   * separate API (`VITNODE_API_URL`) connects to it regardless. Defaults to
   * `false`.
   *
   * `true` serves the socket from the Node/Bun process (Nitro's crossws).
   * `{ transport: "cloudflare" }` serves it from a Durable Object hub on
   * Cloudflare Workers; see "Deploy WebSockets on Cloudflare" in the docs.
   */
  webSocket?: VitNodeWebSocketOption;
}

/**
 * Loads the whole `.env` into `process.env` for the server (variables already
 * set in the environment win) and defines the public keys for the browser.
 */
export const vitNodeEnv = ({
  clientEnv = [],
  webSocket = false,
}: VitNodeEnvOptions = {}): Plugin => {
  // De-duplicated, so an app may also name one of the package's own keys.
  const keys = [...new Set([...CLIENT_ENV_KEYS, ...clientEnv])];

  return {
    config: (userConfig, { mode }) => {
      // Empty prefix: the server's copy needs the whole `.env`, database and
      // Redis URLs included, not just the public keys.
      const env = loadEnv(mode, userConfig.root ?? process.cwd(), "");

      // `??=`, so a real environment variable - Docker, Vercel, CI - always wins
      // over a `.env` file left in the working directory.
      for (const [key, value] of Object.entries(env)) {
        process.env[key] ??= value;
      }
      if (webSocket !== false)
        process.env.VITNODE_EMBEDDED_WEBSOCKET ??= "true";

      return {
        environments: {
          client: {
            define: Object.fromEntries(
              [...keys, "VITNODE_EMBEDDED_WEBSOCKET"].map(key => [
                `process.env.${key}`,
                // Defined even when unset: the read has to be replaced, or it
                // throws in the browser instead of falling through to the
                // default in `CONFIG`.
                process.env[key] === undefined
                  ? "undefined"
                  : JSON.stringify(process.env[key]),
              ]),
            ),
          },
        },
      };
    },
    name: "vitnode:env",
  };
};

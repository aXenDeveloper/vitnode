import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { PluginManifest } from "@/lib/plugin-manifest";

import { bindApiPlugin } from "@/lib/bind-api-plugin";
import { buildApiPlugin } from "@/lib/plugin";
import { json } from "@/modules/openapi";

import { integrationClient } from "./client";

/**
 * Opt-in API half of a sample plugin. Use a new plugin's generated manifest.
 * Its only data route is `GET /example/guilds` for the signed-in member.
 *
 * @example
 * ```ts
 * // src/config.api.ts
 * import type { ApiPluginContract } from "@vitnode/api/lib/plugin";
 *
 * import { integrationExampleApiPlugin } from "@vitnode/api/integrations/example";
 *
 * import { manifest } from "@/manifest.gen";
 *
 * export const exampleApiPlugin = () => integrationExampleApiPlugin(manifest);
 * export type VitNodeApiPlugin = ApiPluginContract<ReturnType<typeof exampleApiPlugin>>;
 * ```
 */
export const integrationExampleApiPlugin = <const Id extends string>(
  manifest: PluginManifest<Id>,
) => {
  const { buildModule, buildRoute } = bindApiPlugin(manifest);
  const guilds = buildRoute({
    termsAcceptance: "enforce",
    route: {
      method: "get",
      path: "/guilds",
      responses: {
        200: json(
          z.array(z.object({ id: z.string(), name: z.string() })),
          "Your Discord servers",
        ),
        401: { description: "Not signed in" },
        403: { description: "Discord server access has not been granted" },
      },
    },
    handler: async c => {
      if (!c.get("user")) throw new HTTPException(401);
      const servers = await integrationClient(c, manifest.id).execute(
        "servers",
        "listGuilds",
        {},
      );

      return c.json(servers, 200, { "Cache-Control": "private, no-store" });
    },
  });

  return buildApiPlugin({
    manifest,
    integrations: [
      {
        provider: "discord",
        permission: "servers",
        operations: ["listGuilds"],
      },
      {
        provider: "discord",
        permission: "roles",
        operations: ["getGuildMember"],
      },
      {
        provider: "google",
        permission: "availability",
        operations: ["freeBusy"],
      },
    ],
    modules: [buildModule({ name: "example", routes: [guilds] })],
  });
};

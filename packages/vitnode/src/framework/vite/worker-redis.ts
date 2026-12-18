import type { NitroModule } from "nitro/types";

import { normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Rolldown bundles the literal require as a call to its CommonJS initializer.
// The synchronous API calls it only when a cache client is configured.
export const workerRedisPlugin = (factory: string) => ({
  name: "vitnode:worker-redis",
  load(id: string) {
    if (!id.endsWith("redis-factory.js") || normalize(id) !== factory)
      return null;
    return 'export const createClient = options => require("redis").createClient(options);';
  },
});

export const workerRedisNitroModule: NitroModule = {
  name: "vitnode:worker-redis",
  setup: nitro => {
    nitro.hooks.hook("build:config", (_nitro, { rolldown }) => {
      if (!rolldown) return;
      const factory = fileURLToPath(
        import.meta.resolve("@vitnode/api/lib/redis-factory"),
      );
      rolldown.plugins = [workerRedisPlugin(factory), rolldown.plugins];
    });
  },
};

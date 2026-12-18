import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { workerRedisPlugin } from "./worker-redis";

it("defers Redis only for the API cache factory and forwards its options", async () => {
  const client = fileURLToPath(
    import.meta.resolve("@vitnode/api/lib/redis-factory"),
  );
  const plugin = workerRedisPlugin(client);
  expect(plugin.load("/another/redis-factory.js")).toBeNull();
  expect(plugin.load("redis")).toBeNull();
  const source = plugin.load(client);
  const fixture = `
    export let loads = 0;
    function require() {
      loads++;
      return { createClient: options => options };
    }
    ${source}
  `;
  const url =
    "data:text/javascript;base64," + Buffer.from(fixture).toString("base64");
  const factory: { createClient: (options: object) => object; loads: number } =
    await import(url);
  expect(factory.loads).toBe(0);
  const options = { disableOfflineQueue: true };
  expect(factory.createClient(options)).toBe(options);
  expect(factory.loads).toBe(1);
});

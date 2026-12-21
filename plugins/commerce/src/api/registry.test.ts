import { expect, it } from "vitest";

import type { Ctx } from "./common";

import { quoteSchema } from "../schemas";
import { executeAction, type Handler, registry } from "./registry";
it("replays the same operation after a lost receipt and keeps independent steps", async () => {
  const effects = new Set<string>();
  const h: Handler = {
    owner: "test",
    type: "trial",
    version: 1,
    name: "grant",
    schema: quoteSchema,
    check: async () => await Promise.resolve(true),
    execute: async (_, op) => {
      const replay = effects.has(op.key);
      effects.add(op.key);
      if (!replay) throw new Error("lost receipt");
      return await Promise.resolve(op.key);
    },
  };
  const item = quoteSchema.parse({
    name: "Trial",
    source: "test:trial:1",
    version: 1,
    quantity: 1,
    variant: "VIP",
    productId: 3,
    revision: 1,
    days: 1,
    currency: "PLN",
    amount: 0,
    seller: "owner",
    store: "Shop",
    channel: "direct",
  });
  const engine = registry([h, { ...h, name: "notify" }]);
  expect(engine.plan(item.source)).toHaveLength(2);
  expect(engine.plan("missing:trial:1")).toHaveLength(0);
  const run = async () =>
    await executeAction(h, {} as Ctx, { item, userId: 2, key: "order:0" });
  await expect(run()).rejects.toThrow("lost receipt");
  expect(await run()).toBe("order:0");
  expect(effects.size).toBe(1);
});

import { Hono } from "hono";
import { expect, it } from "vitest";

import { pageDataMiddleware, readPagePart } from "./page-data";
import { createRequestMemo } from "./request-scope";

it("keeps viewer data within one page, shares reads and prevents recursion", async () => {
  const app = new Hono();
  const memo = createRequestMemo<string>();
  let reads = 0;
  app.use(pageDataMiddleware(app.fetch));
  app.get("/api/item", async c => {
    const user = c.req.header("cookie") ?? "";
    if (!user) return c.json({ error: "denied" }, 403);
    const item = await memo.get(c, "viewer", async () => {
      reads++;
      return Promise.resolve(user);
    });
    return c.json({ item, nested: await readPagePart(c, "/api/item") }, 200, {
      "Cache-Control": "private, no-store",
    });
  });
  app.get("/api/page", async c =>
    c.json(
      await Promise.all([
        readPagePart(c, "/api/item"),
        readPagePart(c, "/api/item"),
        readPagePart(c, "/api/../item"),
        readPagePart(c, "https://outside.invalid/api/item"),
      ]),
    ),
  );
  const run = async (cookie: string) =>
    await (await app.request("/api/page", { headers: { cookie } })).json();
  const [first, second, guest] = await Promise.all([
    run("id=1"),
    run("id=2"),
    run(""),
  ]);
  const reply = (item: string) => ({
    body: { item, nested: null },
    private: true,
    path: "/api/item",
  });
  expect(first).toEqual([reply("id=1"), reply("id=1"), null, null]);
  expect(second).toEqual([reply("id=2"), reply("id=2"), null, null]);
  expect(guest).toEqual([null, null, null, null]);
  expect(reads).toBe(2);
});

it("never replays cookie-setting responses", async () => {
  const app = new Hono();
  app.use(pageDataMiddleware(app.fetch));
  app.get("/api/item", c =>
    c.json({ ok: true }, 200, { "Set-Cookie": "id=1" }),
  );
  app.get("/api/page", async c =>
    c.json({ part: await readPagePart(c, "/api/item") }),
  );
  expect(await (await app.request("/api/page")).json()).toEqual({ part: null });
});

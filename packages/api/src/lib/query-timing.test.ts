import { Hono } from "hono";
import { expect, it } from "vitest";

import { createQueryTiming } from "./query-timing";

it("keeps overlapping SQL counts separate without exposing query details", async () => {
  const { logger, middleware } = createQueryTiming();
  const app = new Hono();
  app.use(middleware);
  app.get("/:count", async c => {
    for (let i = 0; i < Number(c.req.param("count")); i++) {
      await Promise.resolve();
      logger.logQuery("SELECT private", ["private"]);
    }
    return c.text("ok");
  });
  const results = await Promise.all([app.request("/2"), app.request("/4")]);
  for (const [index, response] of results.entries()) {
    const timing = response.headers.get("server-timing");
    expect(timing).toContain(`sql;desc="${index === 0 ? "2" : "4"} queries"`);
    expect(timing).not.toContain("private");
  }
});

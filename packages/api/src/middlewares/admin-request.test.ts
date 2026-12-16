import type { Context } from "hono";

import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { isAdminRequest } from "./global.middleware";

const classify = async (path: string) => {
  const app = new Hono().basePath("/api");
  let admin: boolean | undefined;
  app.use("*", async (c: Context, next) => {
    admin = isAdminRequest(c);
    await next();
  });
  app.get("/@vitnode/forum/topics/:slug", c => c.text("topic"));
  app.get("/@vitnode/core/admin/users/:id", c => c.text("user"));
  app.get("/@vitnode/core/admin", c => c.text("root"));
  app.get("/@vitnode/core/users/admin-sign-in", c => c.text("sign in"));
  await app.request(path);

  return admin;
};

describe("isAdminRequest", () => {
  it.each([
    ["a nested admin route", "/api/@vitnode/core/admin/users/7", true],
    ["the admin segment at the end", "/api/@vitnode/core/admin", true],
    [
      "a public route whose dynamic value is admin",
      "/api/@vitnode/forum/topics/admin",
      false,
    ],
    [
      "a segment that only starts with admin",
      "/api/@vitnode/core/users/admin-sign-in",
      false,
    ],
    [
      "an unknown path containing /admin/",
      "/api/@vitnode/core/nothing/admin/x",
      false,
    ],
  ])("classifies %s", async (_, path, expected) => {
    expect(await classify(path)).toBe(expected);
  });
});

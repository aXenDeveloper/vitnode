import { validateAdminRoutePolicies } from "@vitnode/api/lib/admin-route-policy";
import { describe, expect, it } from "vitest";

import { forumApiPlugin } from "@/config.api";

describe("forum admin routes", () => {
  it("all declare an AdminCP policy", () => {
    const { hono } = forumApiPlugin();

    expect(hono.routes.some(route => route.path.includes("/admin/"))).toBe(
      true,
    );
    expect(validateAdminRoutePolicies(hono.routes).issues).toEqual([]);
  });
});

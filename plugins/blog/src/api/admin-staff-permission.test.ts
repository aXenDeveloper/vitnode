import { validateAdminRoutePolicies } from "@vitnode/api/lib/admin-route-policy";
import { describe, expect, it } from "vitest";

import { blogApiPlugin } from "@/config.api";

describe("blog admin routes", () => {
  it("all declare an AdminCP policy", () => {
    const { hono } = blogApiPlugin();

    expect(hono.routes.some(route => route.path.includes("/admin/"))).toBe(
      true,
    );
    expect(validateAdminRoutePolicies(hono.routes).issues).toEqual([]);
  });
});

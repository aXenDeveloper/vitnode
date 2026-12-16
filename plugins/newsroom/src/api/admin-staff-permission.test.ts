import { validateAdminRoutePolicies } from "@vitnode/api/lib/admin-route-policy";
import { describe, expect, it } from "vitest";

import { newsroomApiPlugin } from "@/config.api";

describe("newsroom admin routes", () => {
  it("all declare an AdminCP policy", () => {
    const { hono } = newsroomApiPlugin();

    expect(hono.routes.some(route => route.path.includes("/admin/"))).toBe(
      true,
    );
    expect(validateAdminRoutePolicies(hono.routes).issues).toEqual([]);
  });
});

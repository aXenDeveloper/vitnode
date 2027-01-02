import { expect, it } from "vitest";

import {
  featureAdminPath,
  featureRouteTree,
  featureRowPath,
} from "./feature-routes";

it("writes a table in an address the way a router reads it", () => {
  const rows = { name: "salon", rowPages: ["services", "timeOff"] };

  expect(featureRowPath(rows, "services", 3)).toBe("/salon/3");
  expect(featureRowPath(rows, "timeOff", 3)).toBe("/salon/time-off/3");
  expect(featureAdminPath("salon", "timeOff")).toBe(
    "/admin/features/salon/time-off",
  );
});

it("opens a feature's tables in the AdminCP only", () => {
  const routes = featureRouteTree([
    {
      admin: ["services", "timeOff"],
      load: async () => await Promise.resolve({}),
      name: "salon",
    },
  ]);

  expect(routes).toMatchObject([
    { area: undefined, path: "/salon" },
    { area: "admin", path: "/admin/features/salon" },
    { area: "admin", path: "/admin/features/salon/time-off" },
  ]);
});

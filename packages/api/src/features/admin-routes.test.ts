import { OpenAPIHono } from "@hono/zod-openapi";
import { expect, it } from "vitest";

import { defineFeature, text } from "@/feature";
import { findAdminRoutesWithoutStaffPermission } from "@/lib/route";

import { resolveFeature } from "./define";
import { buildFeaturesPlugin } from "./plugin";

const plugin = buildFeaturesPlugin(
  [
    resolveFeature(
      "notes",
      defineFeature({
        tables: {
          notes: {
            columns: { text: text() },
            create: "member",
            read: "everyone",
          },
        },
        title: "Notes",
      }),
    ),
  ],
  { timeZone: "UTC" },
);

it("serves the AdminCP the same routes, each behind the feature's permission", () => {
  const app = new OpenAPIHono();
  app.route("/features", plugin.hono);
  const paths = app.routes.map(({ path }) => path);

  expect(paths).toContain("/features/notes/notes");
  expect(paths).toContain("/features/admin/notes/notes");
  expect(findAdminRoutesWithoutStaffPermission(app)).toEqual([]);
});

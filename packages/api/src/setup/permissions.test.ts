import { describe, expect, it } from "vitest";

import {
  listModeratorPermissions,
  missingGrants,
  resolveModeratorPermissions,
} from "./permissions";

const entry = (
  permission: string,
  dependsOn: string[] = [],
  scope?: string,
) => ({
  dependsOn,
  permission,
  ...(scope ? { scope } : {}),
});

const catalog = listModeratorPermissions([
  {
    moderator: {
      comment: [
        entry("can_view_hidden"),
        entry("can_hide", ["can_view_hidden"]),
      ],
      topic: [entry("can_close", [], "forum.forums")],
    },
    pluginId: "@vitnode/forum",
  },
  {
    moderator: { comment: [entry("can_view_hidden"), entry("can_hide")] },
    pluginId: "@vitnode/blog",
  },
  {
    moderator: { "bike-repairs": [entry("can_manage")] },
    pluginId: "features",
  },
]);

const keys = (names: string[]) =>
  resolveModeratorPermissions(names, catalog).grants.map(
    ({ module, permission, plugin }) => `${plugin}:${module}:${permission}`,
  );

describe("resolveModeratorPermissions", () => {
  it.each([
    [
      "hide",
      [
        "@vitnode/forum:comment:can_hide",
        "@vitnode/forum:comment:can_view_hidden",
        "@vitnode/blog:comment:can_hide",
      ],
    ],
    ["blog.comment.hide", ["@vitnode/blog:comment:can_hide"]],
    ["topic", ["@vitnode/forum:topic:can_close"]],
    ["bike-repairs", ["features:bike-repairs:can_manage"]],
    ["lock", ["@vitnode/forum:topic:can_close"]],
    ["Topic.can_close", ["@vitnode/forum:topic:can_close"]],
    [
      "view hidden",
      [
        "@vitnode/forum:comment:can_view_hidden",
        "@vitnode/blog:comment:can_view_hidden",
      ],
    ],
  ])("reads %s with what it depends on", (name, expected) => {
    expect(keys([name])).toEqual(expected);
  });

  it("keeps page widgets out of a plain edit", () => {
    const withWidgets = listModeratorPermissions([
      {
        moderator: {
          topic: [entry("can_edit")],
          widgets: [entry("can_edit")],
        },
        pluginId: "@vitnode/forum",
      },
    ]);
    const modules = (name: string) =>
      resolveModeratorPermissions([name], withWidgets).grants.map(
        ({ module }) => module,
      );

    expect(modules("edit")).toEqual(["topic"]);
    expect(modules("widgets")).toEqual(["widgets"]);
  });

  it("covers the whole scope of a scoped permission", () => {
    expect(resolveModeratorPermissions(["close"], catalog).grants).toEqual([
      {
        module: "topic",
        permission: "can_close",
        plugin: "@vitnode/forum",
        scope: { family: "forum.forums", mode: "all" },
      },
    ]);
  });

  it("reports names that match nothing and grants nothing for them", () => {
    expect(resolveModeratorPermissions(["fly"], catalog)).toEqual({
      grants: [],
      unknown: ["fly"],
    });
  });
});

it("leaves a grant staff narrowed to some forums as it is", () => {
  const { grants } = resolveModeratorPermissions(["close", "hide"], catalog);
  const narrowed = {
    module: "topic",
    permission: "can_close",
    plugin: "@vitnode/forum",
    scope: {
      family: "forum.forums",
      ids: ["1"],
      mode: "selected" as const,
    },
  };

  expect(missingGrants([narrowed], grants)).toEqual(
    grants.filter(grant => grant.permission !== "can_close"),
  );
});

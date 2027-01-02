import { describe, expect, it } from "vitest";

import type { ContentTarget } from "./content.server";

import { accessOf, describeActions } from "./moderators.server";

const topic = {
  definition: { id: "forum.topic", permissionModule: "topic" },
  pluginId: "@vitnode/forum",
} as ContentTarget;

describe("accessOf", () => {
  const grant = {
    module: "topic",
    permission: "can_hide",
    plugin: "@vitnode/forum",
  };

  it("follows the grants of the role", () => {
    const role = { permissions: [grant], unrestricted: false };

    expect(accessOf(role, topic, "hide")).toBe("all");
    expect(accessOf(role, topic, "delete")).toBe("none");
    expect(
      accessOf({ permissions: [], unrestricted: true }, topic, "delete"),
    ).toBe("all");
  });

  it("does not take a grant for some forums as one for all", () => {
    const role = {
      permissions: [
        {
          ...grant,
          scope: {
            family: "forum.forums",
            ids: ["1"],
            mode: "selected" as const,
          },
        },
      ],
      unrestricted: false,
    };

    expect(accessOf(role, topic, "hide")).toBe("some");
  });
});

describe("describeActions", () => {
  it("names content types only where they differ", () => {
    expect(
      describeActions(
        new Map([
          ["hide", ["topic", "comment"]],
          ["delete", ["comment"]],
        ]),
        new Map([
          ["hide", ["topic", "comment"]],
          ["delete", ["topic", "comment"]],
        ]),
      ),
    ).toBe("hide and delete (comment)");
  });
});

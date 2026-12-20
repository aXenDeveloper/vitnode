import { describe, expect, it } from "vitest";

import { choices, definitionOf } from "@/tests/profile-fields";

import type { ProfileFieldViewer } from "./policy";
import type { StoredProfileFieldValue } from "./write";

import { projectProfileFields } from "./projection";

const definitions = [
  definitionOf({
    audience: "public",
    id: 1,
    key: "custom.website",
    position: 2,
    type: "url",
  }),
  definitionOf({
    audience: "members",
    id: 2,
    key: "custom.language",
    position: 1,
    settings: choices({ id: "ts" }, { archived: true, id: "rust" }),
    type: "multiselect",
  }),
  definitionOf({
    audience: "owner",
    id: 3,
    position: 3,
    key: "custom.support",
  }),
  definitionOf({
    audience: "staff",
    editableBy: "staff",
    id: 4,
    position: 4,
    key: "custom.note",
  }),
  definitionOf({
    audience: "public",
    id: 5,
    position: 5,
    key: "custom.disabled",
    status: "disabled",
  }),
  definitionOf({
    audience: "public",
    id: 6,
    position: 6,
    key: "custom.mods",
    roleIds: [9],
  }),
  definitionOf({ audience: "public", id: 7, position: 7, key: "custom.empty" }),
  definitionOf({
    audience: "public",
    id: 8,
    position: 8,
    key: "custom.mentor",
    type: "checkbox",
  }),
];
const stored = new Map<number, StoredProfileFieldValue>([
  [1, { audience: "public", value: "https://a.example/" }],
  [2, { audience: "members", value: ["rust"] }],
  [3, { audience: "owner", value: "SUP-1" }],
  [4, { audience: "staff", value: "VIP" }],
  [5, { audience: "public", value: "hidden" }],
  [6, { audience: "public", value: "ineligible" }],
  [7, { audience: "public", value: "  " }],
  [8, { audience: "public", value: false }],
]);

const keys = (viewer: ProfileFieldViewer, memberRoleIds = [1]) =>
  projectProfileFields({ definitions, memberRoleIds, stored, viewer }).map(
    field => field.key,
  );

describe("projectProfileFields", () => {
  it.each([
    ["guest", ["custom.website", "custom.mentor"]],
    ["member", ["custom.language", "custom.website", "custom.mentor"]],
    [
      "owner",
      ["custom.language", "custom.website", "custom.support", "custom.mentor"],
    ],
  ] as const)(
    "shows a %s only what their audience allows, in field order",
    (viewer, expected) => {
      expect(keys(viewer)).toEqual(expected);
    },
  );

  it("never shows staff-only answers on a profile, nor disabled, ineligible or empty ones", () => {
    expect(keys("owner")).not.toEqual(
      expect.arrayContaining([
        "custom.note",
        "custom.disabled",
        "custom.mods",
        "custom.empty",
      ]),
    );
    expect(keys("guest", [1, 9])).toContain("custom.mods");
  });

  it("keeps an answer saved under a narrower audience private after the field widens", () => {
    const widened = definitions.map(field =>
      field.id === 3 ? { ...field, audience: "public" as const } : field,
    );

    expect(
      projectProfileFields({
        definitions: widened,
        memberRoleIds: [1],
        stored,
        viewer: "guest",
      }).map(field => field.id),
    ).not.toContain(3);
  });

  it("names only the choices the answer holds, retired ones included", () => {
    const [language] = projectProfileFields({
      definitions,
      memberRoleIds: [1],
      stored,
      viewer: "member",
    });

    expect(language.choices.map(choice => choice.id)).toEqual(["rust"]);
  });
});

import { z } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { SetupKit, SetupSection } from "./define";
import type { ReadSetupOptions } from "./file";

import { defineSetup } from "./define";
import { readSetupFile, SetupFileError } from "./file";
import { listModeratorPermissions } from "./permissions";

const notes = defineSetup({
  description: "Notes",
  example: "notes: []",
  key: "notes",
  run: async () => Promise.resolve(),
  schema: (kit: SetupKit) =>
    kit.list(
      kit.post({
        color: kit.color.optional(),
        icon: kit.icon.optional(),
        image: kit.upload.optional(),
        pinned: z.boolean().optional(),
        title: kit.text({ min: 3 }),
      }),
      "title",
    ),
});

const ADMIN = "admin: { name: Ada, email: ada@site.test, password: k3x9-p2mv }";
const SHARED = "password: 71qd-zu4w";

const read = (lines: string[], options: Partial<ReadSetupOptions> = {}) =>
  readSetupFile({
    env: {},
    file: "/app/site.yaml",
    iconName: name => (name === "trophy" ? name : undefined),
    label: "site.yaml",
    permissions: listModeratorPermissions([
      {
        moderator: { topic: [{ dependsOn: [], permission: "can_close" }] },
        pluginId: "@vitnode/forum",
      },
    ]),
    sections: [{ pluginId: "notes", section: notes as SetupSection }],
    source: lines.join("\n"),
    storage: false,
    ...options,
  });

const issuesOf = (lines: string[], options?: Partial<ReadSetupOptions>) => {
  try {
    read(lines, options);
  } catch (error) {
    if (error instanceof SetupFileError) return error.issues;
    throw error;
  }

  return [];
};

describe("readSetupFile", () => {
  it("reads the home page, and keeps going after a wrong icon", () => {
    const plan = read([
      ADMIN,
      "home:",
      "  icon: trophy",
      "  text: Lifted daily",
      "  sections:",
      "    Classes:",
      "      - { name: Yoga, price: 12, icon: no-such-icon }",
      "      - Boxing",
      "    About us: We opened in 1999.",
      "  visit: { address: 1 Main St, hours: { Mon–Fri: 7:00–18:00, Sun: closed } }",
    ]);

    expect(plan.home).toEqual({
      icon: "trophy",
      sections: {
        "About us": "We opened in 1999.",
        Classes: [
          { icon: "star", name: "Yoga", price: "12" },
          { name: "Boxing" },
        ],
      },
      text: "Lifted daily",
      visit: {
        address: "1 Main St",
        hours: { "Mon–Fri": "7:00–18:00", Sun: "closed" },
      },
    });
    expect(plan.notes).toEqual([
      expect.stringContaining('There is no icon "no-such-icon"'),
    ]);
  });

  it("keeps the commas of a text without quotes", () => {
    const plan = read([
      ADMIN,
      SHARED,
      "home:",
      "  sections:",
      "    Menu:",
      "      - { name: Loaf, text: Wheat, rye and time, icon: star }",
      "  visit: { address: 1 Main St, Old Town, phone: 555 0142 }",
      "notes:",
      "  - title: First",
      "    comments: [Wraith: Well, yes, always, Loba: Sure, Ann is in., Thanks all]",
    ]);

    expect(plan.home?.sections?.Menu).toEqual([
      { icon: "star", name: "Loaf", text: "Wheat, rye and time" },
    ]);
    expect(plan.home?.visit).toEqual({
      address: "1 Main St, Old Town",
      phone: "555 0142",
    });
    expect(JSON.stringify(plan.sections)).toContain("Well, yes, always");
    expect(JSON.stringify(plan.sections)).toContain('"Sure, Ann is in."');
    expect(JSON.stringify(plan.sections)).toContain('"Thanks all"');
  });

  it("says where a home page item is wrong", () => {
    expect(
      issuesOf([
        ADMIN,
        "home:",
        "  sections:",
        "    Menu:",
        "      - { price: 2 }",
        "      - { name: Tea, cost: 3 }",
      ]),
    ).toEqual([
      "site.yaml:5 home.sections.Menu[0].name is missing",
      "site.yaml:6 home.sections.Menu[1] cost isn't a key here. Valid keys: icon, name, price, text",
    ]);
  });

  it("reads the short forms and collects every member they name", () => {
    const plan = read([
      ADMIN,
      SHARED,
      "members: [Wraith, { name: Octane, email: O@speed.test, password: 9vbn-44xz }]",
      "moderators: { Moderator: [wraith], Helper: { members: Loba, can: close } }",
      "notes:",
      "  - title: First",
      "    icon: trophy",
      "    color: Blue",
      "    comments:",
      "      - Octane: 10",
      "        replies: [Ada: Sure]",
      "        reactions: [Wraith]",
      "      - From the administrator",
      "    reactions: [Octane, Mirage: love]",
    ]);

    expect(plan.members.map(({ email, name }) => [name, email])).toEqual([
      ["Wraith", "wraith@example.com"],
      ["Octane", "o@speed.test"],
      ["Mirage", "mirage@example.com"],
      ["Loba", "loba@example.com"],
    ]);
    expect(plan.members[1]?.password).toBe("9vbn-44xz");
    expect(plan.moderators).toMatchObject([
      { members: ["wraith"], name: "Moderator", permissions: "all" },
      { name: "Helper", permissions: [{ permission: "can_close" }] },
    ]);
    expect(plan.reactions).toEqual(["like", "love"]);
    expect(plan.sections[0]?.value).toEqual([
      {
        color: "hsl(215, 81%, 52%)",
        comments: [
          {
            body: "10",
            by: "Octane",
            reactions: [{ by: "Wraith", reaction: "like" }],
            replies: [{ body: "Sure", by: "Ada", reactions: [], replies: [] }],
          },
          { body: "From the administrator", reactions: [], replies: [] },
        ],
        icon: "icon:trophy",
        reactions: [
          { by: "Octane", reaction: "like" },
          { by: "Mirage", reaction: "love" },
        ],
        title: "First",
      },
    ]);
  });

  it("reads quoted and long forms of a comment like the short one", () => {
    const plan = read([
      ADMIN,
      SHARED,
      "notes:",
      "  - title: First",
      "    comments:",
      '      - "Octane: Fast: very fast"',
      "      - { by: Wraith, text: Hello, replies: ['Ada: Sure'] }",
      '      - text: "Loba: Mine"',
      "      - 'Opening: 9'",
      "      - { text: 'See https://example.com' }",
      '    reactions: ["Octane: love"]',
    ]);

    expect(plan.sections[0]?.value).toMatchObject([
      {
        comments: [
          { body: "Fast: very fast", by: "Octane" },
          {
            body: "Hello",
            by: "Wraith",
            replies: [{ body: "Sure", by: "Ada" }],
          },
          { body: "Mine", by: "Loba" },
          { body: "9", by: "Opening" },
          { body: "See https://example.com" },
        ],
        reactions: [{ by: "Octane", reaction: "love" }],
      },
    ]);
  });

  it("reports every problem at once, each with its line and path", () => {
    const issues = issuesOf([
      "admin: { name: Ada, email: ada, password: Admin123! }",
      SHARED,
      "forum: []",
      "notes:",
      "  - titel: First",
      "    icon: two words",
      "  - title: Second",
      "    by: Wraith",
      "    image: a.png",
      "    comments: [{ Octane: One, Loba: Two }]",
      "    reactions: [wraith]",
      "  - title: second",
      "moderators: { Helper: { can: [fly] } }",
    ]);

    expect(issues.map(issue => issue.split(" ").slice(0, 2).join(" "))).toEqual(
      [
        "site.yaml:1 admin.email",
        "site.yaml:1 admin.password",
        "site.yaml:3 forum",
        "site.yaml:5 notes[0].title",
        "site.yaml:5 notes[0].titel",
        "site.yaml:6 notes[0].icon",
        "site.yaml:9 notes[1].image",
        "site.yaml:10 notes[1].comments[0]",
        "site.yaml:13 moderators.Helper.can[0]",
      ],
    );
    expect(issues[2]).toContain("@vitnode/forum");
    expect(issues[4]).toContain("Valid keys: color, icon, image, pinned");
    expect(issues[8]).toContain("Valid: close");
  });

  it.each([
    [
      "an own reaction",
      ["notes: [{ title: One, by: Wraith, reactions: [wraith] }]"],
      "Wraith can't react to their own post",
    ],
    [
      "two items a second run could not tell apart",
      ["notes: [{ title: One }, { title: one }]"],
      '"one" is in this list twice',
    ],
    [
      "two members with one address",
      ["members: [Wraith, { name: Loba, email: wraith@example.com }]"],
      "Wraith, Loba share the address",
    ],
    [
      "the administrator as a moderator",
      ["moderators: { Moderator: [Ada] }"],
      "can moderate already",
    ],
  ])("refuses %s", (_, lines, message) => {
    expect(issuesOf([ADMIN, SHARED, ...lines]).join("\n")).toContain(message);
  });

  it("asks for a password instead of making one up", () => {
    expect(issuesOf([ADMIN, "members: [Wraith]"])).toEqual([
      expect.stringMatching(
        /password is missing\. Wraith .*password: \w{4}-\w{4}-\w{4}$/,
      ),
    ]);
  });

  it("adds who wrote the starting rows of features, with a password for them", () => {
    const authors = ["Maya", "wraith", "Ada", "Maya"];

    expect(
      read([ADMIN, SHARED, "members: [Wraith]"], { authors }).members.map(
        ({ name }) => name,
      ),
    ).toEqual(["Wraith", "Maya"]);
    expect(read([ADMIN], { authors }).members).toEqual([]);
  });

  it("lets a moderator without a password be an existing member", () => {
    expect(
      read([ADMIN, "moderators: { Moderator: [Wraith] }"]).members,
    ).toEqual([
      { email: "wraith@example.com", emailGiven: false, name: "Wraith" },
    ]);
  });

  it("reads a password from the environment, and says when it is not set", () => {
    const lines = [
      "admin: { email: a@site.test, password: '${ADMIN_PASSWORD}' }",
    ];

    expect(read(lines, { env: { ADMIN_PASSWORD: "k3x9-p2mv" } }).admin).toEqual(
      { email: "a@site.test", name: "Admin", password: "k3x9-p2mv" },
    );
    expect(issuesOf(lines).join()).toContain("ADMIN_PASSWORD");
  });

  it("explains text with a colon that YAML can't read", () => {
    expect(issuesOf([ADMIN, "notes:", "  - title: One: two"]).join()).toMatch(
      /^site\.yaml:3 .*in quotes/,
    );
  });
});

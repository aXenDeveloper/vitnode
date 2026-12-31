import { describe, expect, it } from "vitest";

import { parseAppSpec } from "./app-spec";

const source = `name: classifieds
entities:
  listings:
    fields:
      title: text
      "price?": number
      description: richText
    features:
      ownership: true
      publicApi: true
      approval: true
      search: true
      sort: [title]
      tests: true
    pages: [list, details, create, edit, mine]
  sponsors:
    fields: { name: text }
`;

describe("app spec", () => {
  it("normalizes controls per entity without leaking public options", () => {
    const { entities } = parseAppSpec(source);
    expect(entities).toHaveLength(2);
    expect(entities[0]?.options).toMatchObject({
      approval: true,
      fields: [
        { name: "title", optional: false, type: "text" },
        { name: "price", optional: true, type: "number" },
        { name: "description", optional: false, type: "richText" },
      ],
      ownership: true,
      pages: "list,details,create,edit,mine",
      publicApi: true,
      search: "title",
      sort: "title",
      tests: true,
    });
    expect(entities[1]?.options.publicApi).toBeUndefined();
    expect(entities[1]?.options.pages).toBeUndefined();
  });

  it("supports the equivalent JSON document and explicit search columns", () => {
    const data = {
      entities: {
        places: {
          features: { publicApi: true, search: ["city", "name"] },
          fields: { city: "text", name: "text" },
        },
      },
      name: "guide",
      version: 1,
    };
    expect(parseAppSpec(JSON.stringify(data)).entities[0]?.options.search).toBe(
      "city,name",
    );
  });

  it.each([
    ["name: classifieds", "version: 9\nname: classifieds"],
    ["entities:", "entities: {}\nentities:"],
    ["listings:", "../listings:"],
    ["listings:", "constructor:"],
    ["title: text", "title: 'text,extra:text'"],
    ["title: text", "title: &field text\n      extra: *field"],
    ["title: text", "title: !custom text"],
    ["price?", "id"],
    ["search: true", "search: [missing]"],
    ["approval: true", "approvals: true"],
    ["approval: true", "approval: 'false'"],
    ["ownership: true", "ownership: false"],
    ["publicApi: true", "publicApi: false"],
    ["list, details", "list, list"],
    ["list, details", "list, dashboard"],
  ])("rejects %s replaced with %s", (key, replacement) => {
    expect(() => parseAppSpec(source.replace(key, replacement))).toThrow();
  });
});

describe("app workflows", () => {
  it("normalizes the same workflow in YAML and JSON", () => {
    const yaml = parseAppSpec("name: notes\nworkflows: { help-desk: support }");
    expect(yaml.workflows).toEqual([
      {
        name: "help-desk",
        kind: "support",
        prefix: "notes__help_desk",
        path: "/notes/help-desk",
      },
    ]);
    expect(yaml).toEqual(
      parseAppSpec(
        JSON.stringify({
          name: "notes",
          workflows: { "help-desk": "support" },
        }),
      ),
    );
  });
  it.each([
    "workflows: { admin: support }",
    "workflows: { desk: 'my.module()' }",
    "workflows: { desk: { kind: courses, manage: true } }",
    "workflows: { ../../desk: courses }",
    "workflows: { desk: support }\nentities: { desk: { fields: { title: text } } }",
    "workflows: { limit-1234567890123456789: bookings }",
    "entities: { posts: { fields: { title: text }, pages: [feed, list] } }",
    "entities: { posts: { fields: { title: text }, pages: [crud], features: { ownership: false } } }",
  ])("rejects invalid operation %s", value => {
    expect(() => parseAppSpec("name: notes\n" + value)).toThrow();
  });
});

describe("built-in app presets", () => {
  it("uses the same plan as explicit declarations", () => {
    const compact = parseAppSpec(
      "name: notes\npresets: [bookings, classifieds, courses, support, feed]",
    );
    expect(compact).toEqual(
      parseAppSpec(`name: notes
entities:
  listings:
    fields: { title: text, price: number, body: richText }
    features: { ownership: true, approval: true, search: true }
    pages: [crud]
  posts:
    fields: { title: text, body: richText }
    pages: [feed]
workflows:
  visits: bookings
  library: courses
  desk: support
`),
    );
  });

  it.each([
    "presets: []",
    "presets: feed",
    "presets: [custom]",
    "presets: [feed, feed]",
    "presets: [feed]\nentities: { posts: { fields: { title: text } } }",
    "presets: [bookings]\nworkflows: { visits: courses }",
    "presets: [support]\nentities: { desk: { fields: { title: text } } }",
  ])("rejects a malformed or conflicting shortcut %s", value => {
    expect(() => parseAppSpec("name: notes\n" + value)).toThrow();
  });
});

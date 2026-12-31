import { describe, expect, it } from "vitest";

import { defineContentType } from "./define";
import { field } from "./fields";
import { queryContentReferences } from "./reference-query";

const links = [
  { targetType: "forum.topic", targetKey: "1", count: 3 },
  { targetType: "blog.post", targetKey: "1", count: 3 },
  { targetType: "blog.post", targetKey: "2", count: 9 },
];

describe("cross-plugin links", () => {
  it("allows identical ids on different types and rejects duplicate or malformed keys", () => {
    const { schemas } = defineContentType({
      id: "example.card",
      tableName: "example_cards",
      fields: {
        title: field.text({ required: true }),
        related: field.contentReference({
          types: ["forum.topic", "blog.post"],
        }),
      },
      admin: { titleField: "title" },
    });
    const topic = { targetType: "forum.topic", targetKey: "1" };
    const valid = (related: (typeof topic)[]) =>
      schemas.create.safeParse({ title: "Test", related }).success;
    expect(valid([topic, { ...topic, targetType: "blog.post" }])).toBe(true);
    expect(valid([topic, topic])).toBe(false);
    expect(valid([{ ...topic, targetKey: "01" }])).toBe(false);
    expect(valid([{ ...topic, targetType: "private.note" }])).toBe(false);
  });

  it("filters before aggregates and cursor pagination, with stable ties", () => {
    const options = {
      where: {
        or: [
          { field: "count", between: [2, 4] },
          { field: "targetType", in: ["forum.topic"] },
        ],
      },
      average: "count",
      order: { by: "count", direction: "desc" },
      first: 1,
    } as const;
    const first = queryContentReferences(
      links,
      ["targetType", "count"],
      options,
    );
    expect(first).toMatchObject({ total: 2, average: 3, edges: [links[1]] });
    const next = queryContentReferences(links, ["targetType", "count"], {
      ...options,
      after: first.next ?? "",
    });
    expect(next).toMatchObject({ edges: [links[0]], next: null });
    expect(() =>
      queryContentReferences(links, ["targetType"], options),
    ).toThrow();
  });
});

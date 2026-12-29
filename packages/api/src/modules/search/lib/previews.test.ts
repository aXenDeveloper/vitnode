import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import type { SearchHit } from "@/models/search";

import { readSearchPreviews, withSearchPreviews } from "./previews";

const hit = (overrides: Partial<SearchHit> = {}) =>
  ({
    itemId: 7,
    itemType: "topic",
    pluginId: "forum",
    isPublic: true,
    isHidden: false,
    ...overrides,
  }) as SearchHit;

const image = (name: string) => ({
  type: "image",
  attrs: { src: `https://example.org/${name}.png` },
});

const harness = (rows: object[], idStrategy = "serial") => {
  const findManyByIds = vi.fn().mockResolvedValue(rows);
  const publicService = vi.fn(() => ({ findManyByIds }));
  const model = {
    definition: {
      id: "topic",
      idStrategy,
      fields: {
        body: { kind: "richText" },
        caption: { kind: "text" },
        extra: { kind: "richText" },
        private: { kind: "richText" },
      },
      search: {
        enabled: true,
        contentFields: ["caption", "body", "private", "extra"],
      },
      publicApi: { enabled: true, fields: ["id", "body", "extra", "caption"] },
      views: { enabled: false },
    },
    publicService,
  };
  const core = { contentModels: [{ model, pluginId: "forum" }] };
  const c = {
    get: (name: string) => (name === "core" ? core : undefined),
  } as unknown as Context;
  return { c, findManyByIds, publicService };
};

describe("search previews", () => {
  it("reads each eligible ID once, without attaching a preview to hidden, foreign or inaccessible hits sharing the same page", async () => {
    const { c, findManyByIds } = harness([
      { id: 7, body: image("public"), private: image("private") },
    ]);
    const hits = [
      hit(),
      hit({ isHidden: true }),
      hit({ isPublic: false }),
      hit({ pluginId: "other" }),
      hit({ itemType: "other" }),
      hit({ itemId: 8 }),
      hit({ itemId: "7", languageCode: "pl" }),
    ];
    const result = await withSearchPreviews(c, hits, "pl");
    expect(findManyByIds).toHaveBeenCalledExactlyOnceWith([7, 8], {
      locale: "pl",
      select: ["id", "body", "extra"],
    });
    const media = [expect.objectContaining({ src: image("public").attrs.src })];
    expect(result.map(item => item.preview?.media)).toEqual([
      media,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      media,
    ]);
    expect(result.map(({ preview: _, ...item }) => item)).toEqual(hits);
    findManyByIds.mockResolvedValue([]);
    expect((await readSearchPreviews(c, hits)).size).toBe(0);
  });

  it("skips the service for malformed IDs and non-public matches", async () => {
    const { c, publicService } = harness([]);
    const hits = [
      hit({ itemId: "07" }),
      hit({ isHidden: true }),
      hit({ pluginId: "other" }),
      hit({ itemId: -1 }),
    ];
    expect((await readSearchPreviews(c, hits)).size).toBe(0);
    expect(publicService).not.toHaveBeenCalled();
  });

  it("preserves bigint IDs and stops after four images in field order", async () => {
    const id = "9223372036854775807";
    const { c, findManyByIds } = harness(
      [
        {
          id,
          body: {
            type: "doc",
            content: [
              { type: "image", attrs: { src: "javascript:alert(1)" } },
              image("1"),
              image("2"),
            ],
          },
          extra: { type: "doc", content: [image("3"), image("4"), image("5")] },
        },
      ],
      "bigint",
    );
    const [result] = await withSearchPreviews(c, [hit({ itemId: id })]);
    expect(findManyByIds).toHaveBeenCalledWith([id], expect.anything());
    expect(result?.preview?.media).toEqual(
      ["1", "2", "3", "4"].map(name =>
        expect.objectContaining({ src: image(name).attrs.src }),
      ),
    );
  });
});

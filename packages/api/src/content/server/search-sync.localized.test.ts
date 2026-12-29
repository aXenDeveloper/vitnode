import type { Context } from "hono";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  testLocalizedSearchPageContentType,
  testSearchablePostContentType,
} from "@/tests/content-fixtures";

import { defineContentType } from "../define";
import { field } from "../fields";
import { createContentModel } from "./model";
import { syncContentLocalizedSearch } from "./search-sync";

const model = createContentModel(testLocalizedSearchPageContentType);
const plain = createContentModel(testSearchablePostContentType);

const commentContentType = defineContentType({
  id: "test.localized-page-comment",
  tableName: "test_localized_page_comments",
  fields: {
    slug: field.slug({ generated: true }),
    body: field.text({ required: true }),
    page: field.relation({
      target: () => testLocalizedSearchPageContentType,
      required: true,
      onDelete: "cascade",
    }),
    parent: field.relation({
      self: true,
      nullable: true,
      onDelete: "set null",
    }),
  },
  publication: true,
  visibility: true,
  publicApi: {
    path: "page-comments",
    fields: ["id", "slug", "body", "page", "parent"],
  },
  delivery: { path: "/page-comments/:slug" },
  thread: { parent: "parent", root: "page" },
  admin: { titleField: "slug" },
});
const comments = createContentModel(commentContentType, {
  references: { page: () => model.table.id },
});

const contentModels: { model: unknown; pluginId: string }[] = [];

const search = {
  deleteByContainer: vi.fn(async () => await Promise.resolve()),
  delete: vi.fn(async () => await Promise.resolve()),
  index: vi.fn(async () => await Promise.resolve()),
};

const logged: string[] = [];

const context = () =>
  ({
    get: (key: string) => {
      if (key === "search") return search;
      if (key === "core") return { contentModels };
      if (key === "log") {
        return {
          error: async (message: string) => {
            logged.push(message);

            return await Promise.resolve();
          },
        };
      }

      throw new Error(
        `A delete must not read "${key}" - the rows it would read are gone.`,
      );
    },
  }) as unknown as Context;

const row = {
  featured: false,
  id: 7,
  publishedAt: new Date("2026-01-01T00:00:00Z"),
  status: "published",
};

beforeEach(() => {
  search.delete.mockClear();
  search.deleteByContainer.mockClear();
  search.index.mockClear();
  contentModels.length = 0;
  logged.length = 0;
});

describe("deleting a translation", () => {
  it("removes that language's document and no other", async () => {
    const outcomes = await syncContentLocalizedSearch(context(), model, {
      locale: "pl",
      operation: "delete",
      pluginId: "@vitnode/example",
      row,
    });

    expect(search.delete).toHaveBeenCalledTimes(1);
    expect(search.delete).toHaveBeenCalledWith(
      "test.localized-search-page",
      7,
      "pl",
    );
    expect(outcomes).toEqual([
      {
        action: "delete",
        documentId: "test.localized-search-page:7:pl",
      },
    ]);
  });

  it("names the language in the diagnostic id", async () => {
    const [outcome] = await syncContentLocalizedSearch(context(), model, {
      locale: "pl",
      operation: "delete",
      pluginId: "@vitnode/example",
      row,
    });

    expect(outcome.documentId).toBe("test.localized-search-page:7:pl");
  });

  it("enumerates nothing, because the translation rows are already gone", async () => {
    // The fake context throws on any key but `search` and `log`, so reading the
    // translation table would fail.
    await expect(
      syncContentLocalizedSearch(context(), model, {
        locale: "pl",
        operation: "delete",
        pluginId: "@vitnode/example",
        row,
      }),
    ).resolves.toHaveLength(1);
  });

  it("treats a blank locale as no locale rather than as a language", async () => {
    await syncContentLocalizedSearch(context(), model, {
      locale: "   ",
      operation: "delete",
      pluginId: "@vitnode/example",
      row,
    });

    expect(search.delete).toHaveBeenCalledWith(
      "test.localized-search-page",
      7,
      undefined,
    );
  });
});

describe("deleting the record", () => {
  it("removes every language in one call", async () => {
    const outcomes = await syncContentLocalizedSearch(context(), model, {
      operation: "delete",
      pluginId: "@vitnode/example",
      row,
    });

    // No language argument, so every `(itemType, itemId, *)` row goes.
    expect(search.delete).toHaveBeenCalledWith(
      "test.localized-search-page",
      7,
      undefined,
    );
    expect(outcomes).toEqual([
      { action: "delete", documentId: "test.localized-search-page:7" },
    ]);
  });

  it("removes its comments' documents, but not for one translation", async () => {
    contentModels.push({ model: comments, pluginId: "@vitnode/example" });
    const remove = async (locale?: string) =>
      await syncContentLocalizedSearch(context(), model, {
        locale,
        operation: "delete",
        pluginId: "@vitnode/example",
        row,
      });

    await remove("pl");
    expect(search.deleteByContainer).not.toHaveBeenCalled();

    await remove();
    expect(search.deleteByContainer).toHaveBeenCalledWith({
      containerId: 7,
      containerType: "test.localized-search-page",
      itemType: "test.localized-page-comment",
    });
  });

  it("keeps the mutation successful when the engine throws", async () => {
    search.delete.mockRejectedValueOnce(new Error("engine unavailable"));

    const [outcome] = await syncContentLocalizedSearch(context(), model, {
      locale: "pl",
      operation: "delete",
      pluginId: "@vitnode/example",
      row,
    });

    expect(outcome.error?.message).toBe("engine unavailable");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain("test.localized-search-page:7:pl");
  });
});

describe("a content type that is not localized", () => {
  it("is never routed through the localized sync", async () => {
    const outcomes = await syncContentLocalizedSearch(context(), plain, {
      locale: "pl",
      operation: "delete",
      pluginId: "@vitnode/example",
      row,
    });

    expect(outcomes).toEqual([]);
    expect(search.delete).not.toHaveBeenCalled();
  });
});

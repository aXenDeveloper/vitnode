import type { Context } from "hono";

import { describe, expect, it } from "vitest";

import {
  testCategoryContentType,
  testPostContentType,
  testSearchablePostContentType,
} from "@/tests/content-fixtures";
import { testManifest } from "@/tests/manifest";
import { createMemoryDb } from "@/tests/memory-db";

import { buildApiPlugin } from "../../lib/plugin";
import { createContentModel } from "./model";
import { buildContentAdminModule } from "./module";

const PLUGIN_ID = "@vitnode/example";

const categories = createContentModel(testCategoryContentType);
const posts = createContentModel(testPostContentType, {
  references: { category: () => categories.table.id },
});
const searchablePosts = createContentModel(testSearchablePostContentType);

const adminModule = (
  contentTypes: Parameters<typeof buildContentAdminModule>[0]["contentTypes"],
) => buildContentAdminModule({ contentTypes, pluginId: PLUGIN_ID });

describe("buildContentAdminModule search indexers", () => {
  it("registers an indexer for every searchable content type", () => {
    const module = adminModule([categories, posts, searchablePosts]);

    expect(module.searchIndexers?.map(item => item.itemType)).toEqual([
      "test.searchable",
    ]);
  });

  it("registers nothing when no content type opted in", () => {
    expect(adminModule([categories, posts]).searchIndexers).toEqual([]);
  });

  it("stamps the owning plugin on every generated indexer", async () => {
    // The indexer keeps its owner because the rebuild runs in the core cron
    // request, where `c.get("plugin")` is core rather than the content's plugin.
    const plugin = buildApiPlugin({
      manifest: testManifest(PLUGIN_ID),
      modules: [adminModule([searchablePosts])],
    });
    const at = new Date("2026-01-01T00:00:00.000Z");
    const { db } = createMemoryDb([
      [
        searchablePosts.table,
        [
          {
            createdAt: at,
            id: 1,
            publishedAt: at,
            slug: "hello",
            status: "published",
            title: "Hello",
            updatedAt: at,
          },
        ],
      ],
    ]);
    const c = {
      get: (key: string) => (key === "db" ? db : undefined),
    } as unknown as Context;
    const [indexer] = plugin.searchIndexers ?? [];

    expect(plugin.searchIndexers).toHaveLength(1);
    await expect(indexer.load(c, 0, 10)).resolves.toMatchObject({
      documents: [{ itemType: "test.searchable", pluginId: PLUGIN_ID }],
    });
  });

  it("keeps a manual indexer alongside a generated one", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest(PLUGIN_ID),
      modules: [adminModule([categories, posts, searchablePosts])],
      searchIndexers: [
        {
          itemType: "example_legacy",
          load: async () =>
            await Promise.resolve({ documents: [], itemsRead: 0 }),
        },
      ],
    });

    expect(plugin.searchIndexers?.map(item => item.itemType)).toEqual([
      "example_legacy",
      "test.searchable",
    ]);
  });

  it("rejects a manual indexer that collides with a generated one", () => {
    expect(() =>
      buildApiPlugin({
        manifest: testManifest(PLUGIN_ID),
        modules: [adminModule([searchablePosts])],
        searchIndexers: [
          {
            itemType: "test.searchable",
            load: async () =>
              await Promise.resolve({ documents: [], itemsRead: 0 }),
          },
        ],
      }),
    ).toThrow(/Duplicate search indexer for item type "test.searchable"/);
  });

  it("reaches the plugin through the nested module tree", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest(PLUGIN_ID),
      modules: [adminModule([categories, posts, searchablePosts])],
    });

    expect(plugin.searchIndexers?.map(item => item.itemType)).toEqual([
      "test.searchable",
    ]);
    // The same module still drives the registry and the permissions.
    expect(plugin.contentTypes?.map(item => item.id)).toEqual([
      "test.category",
      "test.post",
      "test.searchable",
    ]);
  });
});

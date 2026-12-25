import { describe, expect, it } from "vitest";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { buildContentPublicModule } from "@/content/server/public-module";
import { defineStaffPermissions } from "@/lib/staff-permissions";
import {
  testArticleContentType,
  testCategoryContentType,
  testDeliveredPostContentType,
  testSearchablePostContentType,
} from "@/tests/content-fixtures";
import { testManifest } from "@/tests/manifest";

import type { SearchIndexer } from "../models/search";

import { validateSearchIndexers } from "../models/search";
import { buildModule } from "./module";
import { buildApiPlugin } from "./plugin";

const contentModule = buildModule({
  pluginId: "@vitnode/example",
  name: "content",
  routes: [],
  contentTypes: [testArticleContentType, testCategoryContentType],
});

const adminModule = buildModule({
  pluginId: "@vitnode/example",
  name: "admin",
  routes: [],
  modules: [contentModule],
});

describe("buildApiPlugin content types", () => {
  it("collects content types from nested modules", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [adminModule],
    });

    expect(plugin.contentTypes?.map(item => item.id)).toEqual([
      "test.article",
      "test.category",
    ]);
  });

  it("derives staff permissions for each collected content type", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [adminModule],
    });

    expect(plugin.permissionStaff?.admin?.article).toEqual([
      "can_view",
      { dependsOn: ["can_view"], permission: "can_create" },
      { dependsOn: ["can_view"], permission: "can_edit" },
      { dependsOn: ["can_view"], permission: "can_delete" },
    ]);
    expect(plugin.permissionStaff?.admin?.category).toBeDefined();
  });

  it("keeps hand-declared permissions and other modules intact", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [adminModule],
      permissionStaff: defineStaffPermissions(
        testManifest("@vitnode/example"),
        {
          admin: { article: ["can_view"], posts: ["can_view"] },
          moderator: { posts: ["can_edit"] },
        },
      ),
    });

    expect(plugin.permissionStaff?.admin?.article).toEqual(["can_view"]);
    expect(plugin.permissionStaff?.admin?.posts).toEqual(["can_view"]);
    expect(plugin.permissionStaff?.moderator?.posts).toEqual(["can_edit"]);
  });

  it("refuses staff permissions declared for another plugin", () => {
    expect(() =>
      buildApiPlugin({
        manifest: testManifest("@vitnode/example"),
        modules: [],
        permissionStaff: defineStaffPermissions(
          testManifest("@vitnode/other"),
          {
            admin: { posts: ["can_view"] },
          },
        ),
      }),
    ).toThrow(/registers the staff permissions of "@vitnode\/other"/);
  });

  it("leaves permissionStaff untouched for a plugin with no content types", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [],
    });

    expect(plugin.contentTypes).toEqual([]);
    expect(plugin.permissionStaff).toBeUndefined();
  });

  it("rejects two content types sharing a table inside one plugin", () => {
    const duplicate = buildModule({
      pluginId: "@vitnode/example",
      name: "content",
      routes: [],
      contentTypes: [testArticleContentType, testArticleContentType],
    });

    expect(() =>
      buildApiPlugin({
        manifest: testManifest("@vitnode/example"),
        modules: [duplicate],
      }),
    ).toThrow(/Duplicate content type id/);
  });
});

const indexer = (itemType: string): SearchIndexer => ({
  itemType,
  load: async () => await Promise.resolve({ documents: [], itemsRead: 0 }),
});

describe("buildApiPlugin tag limits", () => {
  const tagged = defineContentType({
    id: "test.tagged",
    tableName: "test_tagged",
    publication: true,
    fields: {
      title: field.text({ required: true, maxLength: 200 }),
      slug: field.slug({ source: "title" }),
    },
    publicApi: { path: "tagged", fields: ["id", "title", "slug"] },
    tags: { max: 5 },
  });
  const build = (contentTagLimits: Record<string, unknown>) =>
    buildApiPlugin({
      contentTagLimits: contentTagLimits as Record<string, number>,
      manifest: testManifest("@vitnode/example"),
      modules: [
        buildModule({
          contentTypes: [tagged, testArticleContentType],
          name: "content",
          pluginId: "@vitnode/example",
          routes: [],
        }),
      ],
    });

  it.each([1, 20])("accepts %s", max => {
    expect(build({ [tagged.id]: max }).contentTagLimits).toEqual({
      [tagged.id]: max,
    });
  });

  it.each([0, 21, -1, 2.5, "10", null, Number.NaN])(
    "stops the app at startup for %s",
    max => {
      expect(() => build({ [tagged.id]: max })).toThrow(
        /@vitnode\/example.*test\.tagged.*from 1 to 20/,
      );
    },
  );

  it.each([testArticleContentType.id, "forum.topic"])(
    "refuses one for %s, which isn't its own type with tags",
    id => {
      expect(() => build({ [id]: 5 })).toThrow(id);
    },
  );
});

describe("buildApiPlugin search indexers", () => {
  it("collects indexers from nested modules", () => {
    const nested = buildModule({
      pluginId: "@vitnode/example",
      name: "content",
      routes: [],
      searchIndexers: [indexer("test.article")],
    });

    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [
        buildModule({
          pluginId: "@vitnode/example",
          name: "admin",
          routes: [],
          modules: [nested],
        }),
      ],
    });

    expect(plugin.searchIndexers?.map(item => item.itemType)).toEqual([
      "test.article",
    ]);
  });

  it("merges root-level indexers with collected ones", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [
        buildModule({
          pluginId: "@vitnode/example",
          name: "content",
          routes: [],
          searchIndexers: [indexer("test.article")],
        }),
      ],
      searchIndexers: [indexer("blog_post")],
    });

    expect(plugin.searchIndexers?.map(item => item.itemType)).toEqual([
      "blog_post",
      "test.article",
    ]);
  });

  it("leaves a plugin with no indexers alone", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/example"),
      modules: [adminModule],
    });

    expect(plugin.searchIndexers).toEqual([]);
  });

  it("rejects the same item type registered twice", () => {
    expect(() =>
      buildApiPlugin({
        manifest: testManifest("@vitnode/example"),
        modules: [
          buildModule({
            pluginId: "@vitnode/example",
            name: "content",
            routes: [],
            searchIndexers: [indexer("test.article")],
          }),
        ],
        searchIndexers: [indexer("test.article")],
      }),
    ).toThrow(/Duplicate search indexer for item type "test.article"/);
  });
});

describe("validateSearchIndexers", () => {
  it("retains each plugin's ownership after collection", () => {
    // What the AdminCP reports a collection's owner from, and what the rebuild
    // stamps on a legacy document.
    const collected = [
      ...(buildApiPlugin({
        manifest: testManifest("@vitnode/example"),
        searchIndexers: [indexer("test.article")],
      }).searchIndexers ?? []),
    ].map(item => ({ ...item, pluginId: "@vitnode/example" }));
    const other = [
      ...(buildApiPlugin({
        manifest: testManifest("@vitnode/blog"),
        searchIndexers: [indexer("blog_post")],
      }).searchIndexers ?? []),
    ].map(item => ({ ...item, pluginId: "@vitnode/blog" }));

    expect(
      validateSearchIndexers([...collected, ...other]).map(item => [
        item.itemType,
        item.pluginId,
      ]),
    ).toEqual([
      ["test.article", "@vitnode/example"],
      ["blog_post", "@vitnode/blog"],
    ]);
  });

  it("names both owners of a collision", () => {
    expect(() =>
      validateSearchIndexers([
        { ...indexer("blog_post"), pluginId: "@vitnode/blog" },
        { ...indexer("blog_post"), pluginId: "@vitnode/other" },
      ]),
    ).toThrow(/both "@vitnode\/blog" and "@vitnode\/other"/);
  });

  it("passes distinct item types through", () => {
    expect(
      validateSearchIndexers([
        { ...indexer("blog_post"), pluginId: "@vitnode/blog" },
        { ...indexer("test.article"), pluginId: "@vitnode/example" },
      ]).map(item => item.itemType),
    ).toEqual(["blog_post", "test.article"]);
  });
});

describe("buildApiPlugin public content URLs", () => {
  const PLUGIN_ID = "@vitnode/example";

  const searchableAdmin = buildModule({
    pluginId: PLUGIN_ID,
    name: "admin",
    routes: [],
    contentTypes: [testSearchablePostContentType, testCategoryContentType],
  });

  const deliveredPublic = buildContentPublicModule({
    pluginId: PLUGIN_ID,
    contentTypes: [createContentModel(testDeliveredPostContentType)],
  });

  it("reports every content type that publishes a URL, however it is exposed", () => {
    const plugin = buildApiPlugin({
      manifest: testManifest(PLUGIN_ID),
      modules: [searchableAdmin, deliveredPublic],
    });

    expect(plugin.publicContentTypes?.map(item => item.id)).toEqual([
      "test.searchable",
      "test.delivered-post",
    ]);
  });

  it("reports nothing for content without delivery or search", () => {
    expect(
      buildApiPlugin({
        manifest: testManifest(PLUGIN_ID),
        modules: [adminModule],
      }).publicContentTypes,
    ).toEqual([]);
  });
});

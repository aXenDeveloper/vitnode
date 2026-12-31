import { describe, expect, it } from "vitest";

import {
  testArticleContentType,
  testCategoryContentType,
  testForumContentType,
  testPostContentType,
  testThreadContentType,
  testTopicContentType,
} from "@/tests/content-fixtures";

import type { RegisteredContentType } from "./registry";
import type { AnyContentTypeDefinition } from "./types";

import { defineContentContainer } from "./containers/define";
import { defineContentType } from "./define";
import { ContentEngineError } from "./errors";
import { field } from "./fields";
import {
  CONTENT_EDIT_HREF_PLACEHOLDER,
  contentAdminHref,
  contentAdminStaffPermission,
  contentCreateHref,
  contentEditHref,
  contentEditHrefTemplate,
  contentModeratorPermissionEntries,
  contentTypeToPath,
  findContentTypeById,
  orderableColumns,
  publicOrderableColumns,
  validateContentTypes,
  withContentPermissions,
} from "./registry";

// `Partial<Parameters<...>>` in `widget()` erases the inferred field map. Only
// this helper widens it.
const entry = (
  definition:
    | RegisteredContentType["definition"]
    | ReturnType<typeof related>
    | ReturnType<typeof widget>,
  pluginId = "@vitnode/example",
): RegisteredContentType => ({
  definition: definition as RegisteredContentType["definition"],
  pluginId,
});

const related = (
  id: string,
  tableName: string,
  fields: Parameters<typeof defineContentType>[0]["fields"],
) =>
  defineContentType({
    id,
    tableName,
    fields,
    admin: {
      permissionModule: tableName,
      form: { fields: Object.keys(fields) },
    },
  });

const widget = (
  overrides: Partial<Parameters<typeof defineContentType>[0]> = {},
) =>
  defineContentType({
    id: "test.widget",
    tableName: "test_widgets",
    fields: { title: field.text({ required: true }) },
    ...overrides,
  });

describe("validateContentTypes", () => {
  it("accepts distinct content types", () => {
    expect(() =>
      validateContentTypes([
        entry(testArticleContentType),
        entry(testCategoryContentType),
      ]),
    ).not.toThrow();
  });

  it("returns entries sorted by id, whatever the registration order", () => {
    const sorted = validateContentTypes([
      entry(testCategoryContentType),
      entry(testArticleContentType),
    ]);

    expect(sorted.map(item => item.definition.id)).toEqual([
      "test.article",
      "test.category",
    ]);
  });

  it("rejects a duplicate content type id and names both plugins", () => {
    expect(() =>
      validateContentTypes([
        entry(widget(), "@vitnode/a"),
        entry(widget({ tableName: "test_widgets_two" }), "@vitnode/b"),
      ]),
    ).toThrow(/@vitnode\/a .* @vitnode\/b/);
  });

  it("rejects a duplicate table name across plugins", () => {
    expect(() =>
      validateContentTypes([
        entry(widget(), "@vitnode/a"),
        entry(widget({ id: "test.other" }), "@vitnode/b"),
      ]),
    ).toThrow(/Table "test_widgets" is claimed by both/);
  });

  // Dots and hyphens both become `_`, so distinct ids can share a module.
  const collidingIds = {
    dotted: { id: "test.kb.article", tableName: "test_kb_articles" },
    hyphenated: { id: "test.kb-article", tableName: "test_kb_article" },
  };

  it("rejects two content types deriving the same permission module in one plugin", () => {
    expect(() =>
      validateContentTypes([
        entry(widget(collidingIds.dotted)),
        entry(widget(collidingIds.hyphenated)),
      ]),
    ).toThrow(/Permission module "kb_article" is derived by both/);
  });

  it("allows the same permission module in different plugins", () => {
    expect(() =>
      validateContentTypes([
        entry(widget(collidingIds.dotted), "@vitnode/a"),
        entry(widget(collidingIds.hyphenated), "@vitnode/b"),
      ]),
    ).not.toThrow();
  });

  it("rejects two plugins claiming the same admin path", () => {
    expect(() =>
      validateContentTypes([
        entry(widget({ admin: { path: "blog/articles" } }), "@vitnode/a"),
        entry(
          widget({
            admin: { path: "blog/articles" },
            id: "test.other",
            tableName: "test_others",
          }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/AdminCP path "blog\/articles" is claimed by both/);
  });

  it("allows an admin path that only looks like another type's id", () => {
    expect(() =>
      validateContentTypes([
        entry(widget({ id: "test.article", tableName: "test_articles" })),
        entry(
          widget({
            admin: { path: "test/articles" },
            id: "test.post",
            tableName: "test_posts",
          }),
        ),
      ]),
    ).not.toThrow();
  });

  it.each(["cursor", "first", "last", "order", "orderBy", "search"])(
    "rejects a field named %s, which would shadow a pagination parameter",
    name => {
      expect(() =>
        validateContentTypes([
          entry(widget({ fields: { [name]: field.text({ required: true }) } })),
        ]),
      ).toThrow(`collides with the "${name}" pagination query parameter`);
    },
  );
});

describe("global index names", () => {
  const other = (
    overrides: Partial<Parameters<typeof defineContentType>[0]> = {},
  ) =>
    widget({
      id: "test.other",
      tableName: "test_others",
      ...overrides,
    });

  /** Every index name a definition resolved to. */
  const namesOf = (definition: ReturnType<typeof widget>) =>
    definition.indexes.map(index => index.name);

  it("accepts two content types whose index names differ", () => {
    expect(() =>
      validateContentTypes([entry(widget()), entry(other())]),
    ).not.toThrow();
  });

  it("does not collide on generated names, because the table name is in them", () => {
    const [first, second] = [widget(), other()];

    expect(namesOf(first)).toContain("test_widgets_created_at_idx");
    expect(namesOf(second)).toContain("test_others_created_at_idx");
    expect(
      namesOf(first).filter(name => namesOf(second).includes(name)),
    ).toEqual([]);
  });

  it("rejects the same explicit index name inside one plugin", () => {
    expect(() =>
      validateContentTypes([
        entry(
          widget({ indexes: [{ name: "shared_title_idx", on: ["title"] }] }),
        ),
        entry(
          other({ indexes: [{ name: "shared_title_idx", on: ["title"] }] }),
        ),
      ]),
    ).toThrow(/Index name "shared_title_idx" is used by both/);
  });

  it("rejects the same explicit index name across plugins", () => {
    expect(() =>
      validateContentTypes([
        entry(
          widget({ indexes: [{ name: "shared_title_idx", on: ["title"] }] }),
          "@vitnode/a",
        ),
        entry(
          other({ indexes: [{ name: "shared_title_idx", on: ["title"] }] }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/Index name "shared_title_idx" is used by both/);
  });

  it("names both owners, with their plugin, content type and table", () => {
    expect(() =>
      validateContentTypes([
        entry(
          widget({ indexes: [{ name: "shared_title_idx", on: ["title"] }] }),
          "@vitnode/a",
        ),
        entry(
          other({ indexes: [{ name: "shared_title_idx", on: ["title"] }] }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(
      '@vitnode/a -> test.widget (table "test_widgets", columns [title]) and @vitnode/b -> test.other (table "test_others", columns [title])',
    );
  });

  it("fails on the duplicate content type first, not on its identical indexes", () => {
    expect(() =>
      validateContentTypes([
        entry(widget(), "@vitnode/a"),
        entry(widget({ tableName: "test_widgets_two" }), "@vitnode/b"),
      ]),
    ).toThrow(/Duplicate content type id/);
  });

  // Only the full name's fingerprint tells these two apart.
  it("keeps shortened generated names distinct when the long originals differ", () => {
    const base = `t_${"a".repeat(56)}`;
    const first = other({ id: "test.long1", tableName: `${base}_x` });
    const second = other({ id: "test.long2", tableName: `${base}_y` });

    const [firstName, secondName] = [first, second].map(
      definition =>
        definition.indexes.find(index => index.on[0] === "createdAt")?.name,
    );

    expect(firstName).not.toBe(secondName);
    expect(firstName).toHaveLength(63);
    expect(secondName).toHaveLength(63);
    expect(() =>
      validateContentTypes([
        entry(first, "@vitnode/a"),
        entry(second, "@vitnode/b"),
      ]),
    ).not.toThrow();
  });
});

describe("withContentPermissions", () => {
  it("derives the four permissions per content type", () => {
    const merged = withContentPermissions({}, [entry(testArticleContentType)]);

    expect(merged?.admin?.article).toEqual([
      "can_view",
      { dependsOn: ["can_view"], permission: "can_create" },
      { dependsOn: ["can_view"], permission: "can_edit" },
      { dependsOn: ["can_view"], permission: "can_delete" },
    ]);
  });

  it("keeps an explicitly declared module untouched", () => {
    const merged = withContentPermissions(
      { admin: { article: ["can_view"] } },
      [entry(testArticleContentType)],
    );

    expect(merged?.admin?.article).toEqual(["can_view"]);
  });

  it("leaves other modules alone", () => {
    const merged = withContentPermissions(
      { admin: { posts: ["can_view", "can_edit"] } },
      [entry(testArticleContentType)],
    );

    expect(merged?.admin?.posts).toEqual(["can_view", "can_edit"]);
    expect(merged?.admin?.article).toBeDefined();
  });

  it("passes the config through untouched when there are no content types", () => {
    const permissionStaff = { admin: { posts: ["can_view"] } };

    expect(withContentPermissions(permissionStaff, [])).toBe(permissionStaff);
  });

  describe("moderator permissions for publicWrite", () => {
    const topicModule = testTopicContentType.permissionModule;
    const createOnly = widget({
      id: "test.suggestion",
      tableName: "test_suggestions",
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
        author: field.user(),
      },
      publication: true,
      publicApi: { path: "suggestions", fields: ["title", "slug"] },
      publicWrite: {
        ownership: { field: "author" },
        create: { fields: ["title"] },
      } as never,
    });

    it("registers can_edit for a content type whose public writes include updates", () => {
      const merged = withContentPermissions({}, [entry(testTopicContentType)]);

      expect(merged?.moderator?.[topicModule]).toEqual([
        "can_edit",
        "can_delete",
        "can_hide",
        "can_approve",
      ]);
    });

    it("registers it for a content type mounted only through the public module", () => {
      const merged = withContentPermissions({}, [], [testTopicContentType]);

      expect(merged?.moderator?.[topicModule]).toEqual([
        "can_edit",
        "can_delete",
        "can_hide",
        "can_approve",
      ]);
      expect(merged?.admin?.[topicModule]).toBeUndefined();
    });

    it("keeps an explicitly declared moderator module", () => {
      const merged = withContentPermissions(
        { moderator: { [topicModule]: ["can_hide"] } },
        [entry(testTopicContentType)],
      );

      expect(merged?.moderator?.[topicModule]).toEqual(["can_hide"]);
    });

    it.each([
      ["a read-only public API", testForumContentType],
      ["no public API at all", testArticleContentType],
    ])("adds no moderator module for %s", (_label, definition) => {
      const merged = withContentPermissions({}, [entry(definition)]);

      expect(merged?.moderator).toBeUndefined();
    });

    it("registers only can_delete and can_approve for a create-only publicWrite", () => {
      const merged = withContentPermissions({}, [entry(createOnly)]);

      expect(merged?.moderator?.[createOnly.permissionModule]).toEqual([
        "can_delete",
        "can_approve",
      ]);
    });

    it("passes the config through when a public-only content type has nothing to add", () => {
      const permissionStaff = { admin: { posts: ["can_view"] } };

      expect(
        withContentPermissions(permissionStaff, [], [testForumContentType]),
      ).toBe(permissionStaff);
    });
  });
});

describe("routing helpers", () => {
  it("maps a content type id onto the default catch-all path", () => {
    expect(contentTypeToPath("example.article")).toBe("example/article");
    expect(contentAdminHref(widget({ id: "example.article" }))).toBe(
      "/admin/example/article",
    );
  });

  it("addresses a content type by its own admin path", () => {
    const renamed = widget({ admin: { path: "blog/articles" } });

    expect(contentAdminHref(renamed)).toBe("/admin/blog/articles");
    expect(contentCreateHref(renamed)).toBe("/admin/blog/articles/create");
    expect(contentEditHref(renamed, 42)).toBe("/admin/blog/articles/42/edit");
  });

  it("builds the generated form page URLs off the list one", () => {
    const article = widget({ id: "example.article" });

    expect(contentCreateHref(article)).toBe("/admin/example/article/create");
    expect(contentEditHref(article, 42)).toBe("/admin/example/article/42/edit");
    expect(contentEditHrefTemplate(article)).toBe(
      `/admin/example/article/${CONTENT_EDIT_HREF_PLACEHOLDER}/edit`,
    );
  });

  it("finds a registered content type by id", () => {
    const entries = validateContentTypes([entry(testArticleContentType)]);

    expect(findContentTypeById(entries, "test.article")?.pluginId).toBe(
      "@vitnode/example",
    );
    expect(findContentTypeById(entries, "test.nope")).toBeUndefined();
  });
});

describe("orderableColumns", () => {
  it("combines the declared allowlist with the system columns", () => {
    expect(orderableColumns(testArticleContentType)).toEqual([
      "title",
      "status",
      "id",
      "createdAt",
      "updatedAt",
    ]);
  });
});

describe("publicOrderableColumns", () => {
  it("is the public allowlist, not the admin one", () => {
    expect(publicOrderableColumns(testPostContentType)).toEqual([
      "publishedAt",
      "title",
    ]);
    expect(publicOrderableColumns(testPostContentType)).not.toContain(
      "createdAt",
    );
  });

  it("is empty for a content type with no public API", () => {
    expect(publicOrderableColumns(testArticleContentType)).toEqual([]);
  });
});

describe("public paths", () => {
  const publicWidget = (id: string, tableName: string, path: string) =>
    defineContentType({
      id,
      tableName,
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
      },
      publication: true,
      publicApi: { path, fields: ["title", "slug"] },
      admin: {
        // Distinct, so the permission-module check does not fire first.
        permissionModule: tableName,
      },
    });

  it("accepts distinct paths", () => {
    expect(() =>
      validateContentTypes([
        entry(publicWidget("test.one", "test_ones", "ones")),
        entry(publicWidget("test.two", "test_twos", "twos")),
      ]),
    ).not.toThrow();
  });

  it("rejects two content types in one plugin claiming the same path", () => {
    expect(() =>
      validateContentTypes([
        entry(publicWidget("test.one", "test_ones", "things")),
        entry(publicWidget("test.two", "test_twos", "things")),
      ]),
    ).toThrow(/Public path "things" is claimed by both/);
  });

  it("allows two plugins to claim the same path", () => {
    expect(() =>
      validateContentTypes([
        entry(publicWidget("first.one", "first_ones", "articles"), "@acme/one"),
        entry(
          publicWidget("second.one", "second_ones", "articles"),
          "@acme/two",
        ),
      ]),
    ).not.toThrow();
  });

  it("names both content types", () => {
    // Boot-time errors are only useful if they say where to go and what to fix.
    expect(() =>
      validateContentTypes([
        entry(publicWidget("test.one", "test_ones", "things"), "@acme/first"),
        entry(publicWidget("test.two", "test_twos", "things"), "@acme/first"),
      ]),
    ).toThrow(
      /@acme\/first -> test\.one.*@acme\/first -> test\.two|@acme\/first -> test\.two.*@acme\/first -> test\.one/,
    );
  });

  it("ignores content types with no public API", () => {
    expect(() =>
      validateContentTypes([
        entry(testArticleContentType),
        entry(testCategoryContentType),
      ]),
    ).not.toThrow();
  });
});

/**
 * Names nobody wrote down.
 *
 * A junction or repeatable child table is generated from a field name, snake-
 * cased and clamped to Postgres' 63-character limit - so two content types can
 * reach the same physical table without either author ever typing it. Postgres
 * would not complain: the second `CREATE TABLE` simply never runs, and from then
 * on two definitions read and write one table. The same applies one level down,
 * to the `UNIQUE (itemId, position)` constraint each of them carries.
 */
describe("generated database identifiers", () => {
  const withRelation = (id: string, tableName: string, field_: string) =>
    related(id, tableName, {
      title: field.text({ required: true }),
      [field_]: field.relation({
        multiple: true,
        target: () => testCategoryContentType,
      }),
    });

  const withRepeatable = (id: string, tableName: string, field_: string) =>
    related(id, tableName, {
      title: field.text({ required: true }),
      [field_]: field.repeatable({
        fields: { question: field.text({ required: true }) },
      }),
    });

  it("accepts advanced content types whose generated names differ", () => {
    expect(() =>
      validateContentTypes([
        entry(withRelation("test.one", "test_ones", "tags")),
        entry(withRepeatable("test.two", "test_twos", "faq")),
      ]),
    ).not.toThrow();
  });

  it("rejects a base table that collides with another type's junction table", () => {
    // `test_ones` + `tags` generates the table the second type declares.
    expect(() =>
      validateContentTypes([
        entry(withRelation("test.one", "test_ones", "tags"), "@vitnode/a"),
        entry(
          related("test.two", "test_ones_tags", {
            title: field.text({ required: true }),
          }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/Table "test_ones_tags" is claimed by both/);
  });

  it("rejects a base table that collides with another type's repeatable table", () => {
    expect(() =>
      validateContentTypes([
        entry(
          related("test.two", "test_ones_faq", {
            title: field.text({ required: true }),
          }),
          "@vitnode/b",
        ),
        entry(withRepeatable("test.one", "test_ones", "faq"), "@vitnode/a"),
      ]),
    ).toThrow(/Table "test_ones_faq" is claimed by both/);
  });

  it("names the field that generated the colliding table", () => {
    expect(() =>
      validateContentTypes([
        entry(withRelation("test.one", "test_ones", "tags"), "@vitnode/a"),
        entry(
          related("test.two", "test_ones_tags", {
            title: field.text({ required: true }),
          }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/the junction table of "tags"/);
  });

  it("rejects two content types generating the same junction table", () => {
    // The second's junction is named after the first's table.
    expect(() =>
      validateContentTypes([
        entry(withRelation("test.one", "test_ones", "tags"), "@vitnode/a"),
        entry(
          withRelation("test.two", "test_ones_tags", "labels"),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/Table "test_ones_tags" is claimed by both/);
  });

  it("registers the generated position constraint in the index namespace", () => {
    // `test_ones` + `faq` generates `test_ones_faq_position_key`.
    expect(() =>
      validateContentTypes([
        entry(withRepeatable("test.one", "test_ones", "faq"), "@vitnode/a"),
        entry(
          related("test.two", "test_twos", {
            title: field.text({ required: true }),
          }),
          "@vitnode/b",
        ),
      ]),
    ).not.toThrow();

    expect(() =>
      validateContentTypes([
        entry(withRepeatable("test.one", "test_ones", "faq"), "@vitnode/a"),
        entry(
          defineContentType({
            id: "test.two",
            tableName: "test_twos",
            fields: { title: field.text({ required: true }) },
            indexes: [{ name: "test_ones_faq_position_key", on: ["title"] }],
            admin: {
              permissionModule: "test_twos",
            },
          }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/Index name "test_ones_faq_position_key" is used by both/);
  });

  it("registers a junction's primary key and target index too", () => {
    for (const name of [
      "test_ones_tags_pk",
      "test_ones_tags_related_item_id_idx",
    ]) {
      expect(() =>
        validateContentTypes([
          entry(withRelation("test.one", "test_ones", "tags"), "@vitnode/a"),
          entry(
            defineContentType({
              id: "test.two",
              tableName: "test_twos",
              fields: { title: field.text({ required: true }) },
              indexes: [{ name, on: ["title"] }],
              admin: {
                permissionModule: "test_twos",
              },
            }),
            "@vitnode/b",
          ),
        ]),
      ).toThrow(new RegExp(`Index name "${name}" is used by both`));
    }
  });

  it("keeps two long generated table names apart by their fingerprint", () => {
    // Both names fill the limit exactly and still differ by fingerprint.
    const base = `t_${"a".repeat(56)}`;
    const first = withRepeatable("test.long1", `${base}_x`, "faq");
    const second = withRepeatable("test.long2", `${base}_y`, "faq");

    const [firstTable, secondTable] = [first, second].map(
      definition => definition.advanced.repeatables[0].tableName,
    );

    expect(firstTable).toHaveLength(63);
    expect(secondTable).toHaveLength(63);
    expect(firstTable).not.toBe(secondTable);
    expect(() =>
      validateContentTypes([
        entry(first, "@vitnode/a"),
        entry(second, "@vitnode/b"),
      ]),
    ).not.toThrow();
  });
});

/**
 * Delivery paths are a **site-wide** namespace, unlike the API paths above.
 *
 * The asymmetry is the whole of this block. A generated API route is
 * `/api/{pluginId}/content/{path}`, so two plugins publishing `articles` do not
 * collide, which is deliberately allowed. A canonical delivery URL is
 * `/articles/{slug}` with no plugin id in it at all, so the same pair really would
 * give one public URL two owners: two resolvers claiming it, two sitemaps listing it,
 * and one slug reservation table with no way to say whose a retired address was.
 */
describe("delivery paths", () => {
  const deliveryWidget = (
    id: string,
    tableName: string,
    path: string,
    { delivery = true }: { delivery?: boolean } = {},
  ) =>
    defineContentType({
      id,
      tableName,
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
      },
      publication: true,
      publicApi: {
        path,
        fields: ["id", "title", "slug"],
      },
      ...(delivery ? { delivery: true } : {}),
      admin: {
        // Distinct, so the permission-module check does not fire first.
        permissionModule: tableName,
      },
    });

  it("still lets two plugins share a path when neither has delivery", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("first.one", "first_ones", "articles", {
            delivery: false,
          }),
          "@acme/one",
        ),
        entry(
          deliveryWidget("second.one", "second_ones", "articles", {
            delivery: false,
          }),
          "@acme/two",
        ),
      ]),
    ).not.toThrow();
  });

  it("rejects two plugins claiming the same delivery path", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
        entry(
          deliveryWidget("news.article", "news_articles", "articles"),
          "@acme/news",
        ),
      ]),
    ).toThrow(ContentEngineError);
  });

  it("names both conflicting owners", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
        entry(
          deliveryWidget("news.article", "news_articles", "articles"),
          "@acme/news",
        ),
      ]),
    ).toThrow(
      /Delivery path "articles" is claimed by both @acme\/blog -> blog\.article and @acme\/news -> news\.article/,
    );
  });

  it("says why the namespace is global", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
        entry(
          deliveryWidget("news.article", "news_articles", "articles"),
          "@acme/news",
        ),
      ]),
    ).toThrow(/site-wide public namespaces and must be globally unique/);
  });

  it("accepts different delivery paths across plugins", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
        entry(
          deliveryWidget("news.article", "news_articles", "news"),
          "@acme/news",
        ),
      ]),
    ).not.toThrow();
  });

  it("rejects two content types in one plugin claiming one delivery path", () => {
    // Both rules are violated; the one naming the narrower fix wins.
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
        entry(
          deliveryWidget("blog.news", "blog_news", "articles"),
          "@acme/blog",
        ),
      ]),
    ).toThrow(/Public path "articles" is claimed by both/);
  });

  it("does not let a non-delivery route reserve the site namespace", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("plain.one", "plain_ones", "articles", {
            delivery: false,
          }),
          "@acme/plain",
        ),
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
      ]),
    ).not.toThrow();
  });

  it("rejects the mixed case whichever order the two arrive in", () => {
    const delivered = () =>
      entry(
        deliveryWidget("blog.article", "blog_articles", "articles"),
        "@acme/blog",
      );
    const other = () =>
      entry(
        deliveryWidget("news.article", "news_articles", "articles"),
        "@acme/news",
      );

    expect(() => validateContentTypes([delivered(), other()])).toThrow(
      ContentEngineError,
    );
    expect(() => validateContentTypes([other(), delivered()])).toThrow(
      ContentEngineError,
    );
  });

  it("leaves one delivery-enabled content type alone", () => {
    expect(() =>
      validateContentTypes([
        entry(
          deliveryWidget("blog.article", "blog_articles", "articles"),
          "@acme/blog",
        ),
      ]),
    ).not.toThrow();
  });
});

describe("contentModeratorPermissionEntries", () => {
  const forums = defineContentContainer({ id: "test.forums", policies: {} });

  const topicIn = (
    publicWrite: Record<string, unknown>,
  ): AnyContentTypeDefinition =>
    defineContentType({
      id: "test.forum-topic",
      tableName: "test_forum_topics",
      publication: true,
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
        author: field.user(),
        forum: field.container({ definition: forums, required: true }),
      },
      publicApi: { path: "forum-topics", fields: ["id", "title", "slug"] },
      publicWrite: {
        ownership: { field: "author" },
        create: { fields: ["title", "forum"] },
        ...publicWrite,
      },
    } as never);

  const topic = topicIn({ update: { fields: ["title"] } });

  const reply: AnyContentTypeDefinition = defineContentType({
    id: "test.forum-reply",
    tableName: "test_forum_replies",
    publication: true,
    fields: {
      slug: field.slug({ generated: true }),
      body: field.text({ required: true }),
      author: field.user(),
      topic: field.relation({
        container: true,
        required: true,
        target: () => topic,
      }),
    },
    publicApi: { path: "forum-replies", fields: ["id", "slug", "body"] },
    publicWrite: {
      ownership: { field: "author" },
      create: { fields: ["body", "topic"] },
      update: { fields: ["body"] },
    },
  } as never);

  const scoped = (permission: string) => ({ permission, scope: forums.id });

  it.each<[string, AnyContentTypeDefinition, unknown[]]>([
    [
      "an unscoped can_edit, can_delete and can_approve in a container without policies",
      testThreadContentType,
      ["can_edit", "can_delete", "can_approve"],
    ],
    [
      "scoped can_edit, can_delete and can_approve in a container with policies",
      topic,
      [scoped("can_edit"), scoped("can_delete"), scoped("can_approve")],
    ],
    [
      "the same, scoped by an inherited container",
      reply,
      [scoped("can_edit"), scoped("can_delete"), scoped("can_approve")],
    ],
    [
      "can_delete and can_approve when public writes cannot update",
      topicIn({}),
      [scoped("can_delete"), scoped("can_approve")],
    ],
  ])("registers %s", (_label, definition, expected) => {
    expect(contentModeratorPermissionEntries(definition)).toEqual(expected);
  });
});

describe("contentAdminStaffPermission", () => {
  it("references a generated permission, owned by the registering plugin", () => {
    expect(
      contentAdminStaffPermission(
        "@vitnode/example",
        entry(widget({ publication: true })).definition,
        "can_publish",
      ),
    ).toEqual({
      module: "widget",
      permission: "can_publish",
      plugin: "@vitnode/example",
      staffType: "admin",
    });
  });

  it("throws for a permission the content type does not generate", () => {
    expect(() =>
      contentAdminStaffPermission(
        "@vitnode/example",
        entry(widget()).definition,
        "can_publish",
      ),
    ).toThrow(/"can_publish" is not generated for the "widget" module/);
  });
});

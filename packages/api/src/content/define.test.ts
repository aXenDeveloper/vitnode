import { describe, expect, it } from "vitest";

import { testCategoryContentType } from "@/tests/content-fixtures";

import type { ContentUserField } from "./types";

import {
  CONTENT_PREVIEW_DEFAULT_TTL_MINUTES,
  CONTENT_REVISION_DEFAULT_RETENTION,
  CONTENT_REVISION_MAX_RETENTION,
  CONTENT_REVISION_MIN_RETENTION,
} from "./const";
import { defineContentContainer } from "./containers/define";
import { defineContentType } from "./define";
import { ContentEngineError } from "./errors";
import { field } from "./fields";

const define = (
  overrides: Partial<Parameters<typeof defineContentType>[0]> = {},
) =>
  defineContentType({
    id: "test.widget",
    tableName: "test_widgets",
    fields: { title: field.text({ required: true }) },
    ...overrides,
  });

describe("defineContentType", () => {
  describe("identifiers", () => {
    it.each([
      ["Article", "not dotted or lowercase"],
      ["example.", "trailing dot"],
      ["example.Article", "uppercase segment"],
      ["example_article", "underscore instead of dot"],
    ])("rejects the id %s (%s)", id => {
      expect(() => define({ id })).toThrow(ContentEngineError);
    });

    it("accepts a dotted lowercase id", () => {
      expect(define({ id: "example.knowledge-article" }).id).toBe(
        "example.knowledge-article",
      );
    });

    it.each(["Test_Widgets", "1widgets", "test-widgets"])(
      "rejects the table name %s",
      tableName => {
        expect(() => define({ tableName })).toThrow(ContentEngineError);
      },
    );

    it("rejects a table name past the Postgres identifier limit", () => {
      expect(() => define({ tableName: "a".repeat(64) })).toThrow(
        /identifier limit/,
      );
    });
  });

  describe("fields", () => {
    it.each(["id", "createdAt", "updatedAt"])(
      "rejects the reserved field name %s",
      name => {
        expect(() =>
          define({ fields: { [name]: field.text({ required: true }) } }),
        ).toThrow(/reserved system column/);
      },
    );

    it("rejects a field name that is not camelCase", () => {
      expect(() =>
        define({ fields: { Title: field.text({ required: true }) } }),
      ).toThrow(/camelCase/);
    });

    it("rejects a content type with no fields", () => {
      expect(() => define({ fields: {} })).toThrow(/at least one field/);
    });

    it("rejects a field that is neither required, nullable, nor defaulted", () => {
      expect(() => define({ fields: { title: field.text() } })).toThrow(
        /needs a default value/,
      );
    });

    it("accepts a defaulted field that is neither required nor nullable", () => {
      expect(() =>
        define({
          fields: { views: field.number({ integer: true, defaultValue: 0 }) },
        }),
      ).not.toThrow();
    });

    it("accepts a dateTime with defaultNow instead of a default value", () => {
      expect(() =>
        define({ fields: { seenAt: field.dateTime({ defaultNow: true }) } }),
      ).not.toThrow();
    });

    it("rejects minLength greater than maxLength", () => {
      expect(() =>
        define({
          fields: {
            title: field.text({ required: true, minLength: 10, maxLength: 5 }),
          },
        }),
      ).toThrow(/minLength 10 greater than maxLength 5/);
    });
  });

  describe("container fields", () => {
    const boards = defineContentContainer({ id: "test.boards" });

    it("accepts a required to-one container relation", () => {
      expect(() =>
        define({
          fields: {
            title: field.text({ required: true }),
            topic: field.relation({
              container: true,
              required: true,
              target: () => testCategoryContentType,
            }),
          },
        }),
      ).not.toThrow();
    });

    it.each([true, false])("accepts a container with required %s", required => {
      expect(() =>
        define({
          fields: {
            title: field.text({ required: true }),
            board: field.container({ definition: boards, required }),
          },
        }),
      ).not.toThrow();
    });

    it.each([
      [
        "a definition that is not a container collection",
        { board: field.container({ definition: {} as typeof boards }) },
        /Container field "board" has no container definition/,
      ],
      [
        "a localized container",
        {
          board: {
            ...field.container({ definition: boards }),
            localized: true,
          },
        },
        /Container field "board" is `localized: true`/,
      ],
      [
        "an optional container that is not nullable",
        {
          board: {
            ...field.container({ definition: boards }),
            nullable: false,
          },
        },
        /"board" is optional but not nullable/,
      ],
      [
        "a required container that is nullable",
        {
          board: {
            ...field.container({ definition: boards, required: true }),
            nullable: true,
          },
        },
        /"board" is required but nullable/,
      ],
      [
        "two container fields",
        {
          board: field.container({ definition: boards }),
          section: field.container({ definition: boards }),
        },
        /declares 2 container fields \(board, section\)/,
      ],
      [
        "a to-many container relation",
        {
          topics: field.relation({
            container: true,
            multiple: true,
            target: () => testCategoryContentType,
          }),
        },
        /Relation "topics" is `container: true` and `multiple: true`/,
      ],
      [
        "a self container relation",
        {
          parent: field.relation({
            container: true,
            nullable: true,
            self: true,
          }),
        },
        /Relation "parent" is `container: true` and `self: true`/,
      ],
      [
        "an optional container relation",
        {
          topic: field.relation({
            container: true,
            nullable: true,
            target: () => testCategoryContentType,
          }),
        },
        /Relation "topic" is `container: true` but not required/,
      ],
      [
        "a container field and a container relation",
        {
          board: field.container({ definition: boards }),
          topic: field.relation({
            container: true,
            required: true,
            target: () => testCategoryContentType,
          }),
        },
        /takes its container from 2 fields \(board, topic\)/,
      ],
      [
        "two container relations",
        {
          topic: field.relation({
            container: true,
            required: true,
            target: () => testCategoryContentType,
          }),
          thread: field.relation({
            container: true,
            required: true,
            target: () => testCategoryContentType,
          }),
        },
        /takes its container from 2 fields \(topic, thread\)/,
      ],
    ])("rejects %s", (_label, fields, message) => {
      expect(() =>
        define({
          fields: { title: field.text({ required: true }), ...fields },
        }),
      ).toThrow(message);
    });
  });

  // `ON DELETE SET NULL` on a NOT NULL column is accepted by Postgres at
  // CREATE TABLE time and only blows up years later, when someone finally
  // deletes a referenced row.
  describe("reference onDelete", () => {
    const withField = (fieldValue: ContentUserField) =>
      define({ fields: { owner: fieldValue } });

    it("rejects a non-nullable user field with `set null`", () => {
      expect(() =>
        withField(
          field.user({ nullable: false, onDelete: "set null", required: true }),
        ),
      ).toThrow(/not nullable/);
    });

    it("rejects a non-nullable relation with `set null`", () => {
      expect(() =>
        define({
          fields: {
            category: field.relation({
              nullable: false,
              onDelete: "set null",
              required: true,
              target: () => testCategoryContentType,
            }),
          },
        }),
      ).toThrow(/not nullable/);
    });

    it("names the field and the content type in the message", () => {
      expect(() =>
        withField(
          field.user({ nullable: false, onDelete: "set null", required: true }),
        ),
      ).toThrow(/test\.widget: Field "owner"/);
    });

    it("accepts a nullable user field with `set null`", () => {
      expect(() =>
        withField(field.user({ nullable: true, onDelete: "set null" })),
      ).not.toThrow();
    });

    it("accepts a nullable relation with `set null`", () => {
      expect(() =>
        define({
          fields: {
            category: field.relation({
              nullable: true,
              onDelete: "set null",
              target: () => testCategoryContentType,
            }),
          },
        }),
      ).not.toThrow();
    });

    it.each(["cascade", "restrict"] as const)(
      "accepts a non-nullable relation with %s",
      onDelete => {
        expect(() =>
          define({
            fields: {
              category: field.relation({
                onDelete,
                required: true,
                target: () => testCategoryContentType,
              }),
            },
          }),
        ).not.toThrow();
      },
    );

    describe("defaults", () => {
      it("makes a bare user field nullable with `set null`", () => {
        const owner = withField(field.user()).fields.owner;

        expect(owner).toMatchObject({ nullable: true, onDelete: "set null" });
      });

      it("falls back to `restrict` when the user field is not nullable", () => {
        const owner = withField(field.user({ nullable: false, required: true }))
          .fields.owner;

        expect(owner).toMatchObject({ nullable: false, onDelete: "restrict" });
      });

      it("defaults a relation to `restrict`", () => {
        const definition = define({
          fields: {
            category: field.relation({
              required: true,
              target: () => testCategoryContentType,
            }),
          },
        });

        expect(definition.fields.category).toMatchObject({
          nullable: false,
          onDelete: "restrict",
        });
      });
    });
  });

  describe("slug fields", () => {
    const defineSlug = (slugField: unknown, extra: object = {}) =>
      define({
        fields: {
          title: field.text({ required: true }),
          views: field.number({ integer: true, defaultValue: 0 }),
          body: field.textarea({ nullable: true }),
          ...extra,
          slug: slugField as ReturnType<typeof field.slug>,
        },
      });

    it("accepts a source that names a text field", () => {
      expect(
        defineSlug(field.slug({ source: "title" })).fields.slug,
      ).toMatchObject({ kind: "slug", nullable: false, source: "title" });
    });

    it("accepts no source at all", () => {
      expect(defineSlug(field.slug()).fields.slug).toMatchObject({
        required: true,
        source: undefined,
      });
    });

    it("is optional in the create payload once it has a source", () => {
      // The engine can always derive it, so demanding it from the caller would
      // be busywork - which is why `field.slug` has no `required` argument.
      expect(
        defineSlug(field.slug({ source: "title" })).fields.slug,
      ).toMatchObject({ required: false });
    });

    it("is optional in the create payload when generated", () => {
      const definition = defineSlug(field.slug({ generated: true }));

      expect(
        definition.schemas.create.safeParse({ title: "Hello" }).success,
      ).toBe(true);
    });

    it.each([
      [
        "a source",
        field.slug({ generated: true, source: "title" } as never),
        {},
        /is both `generated: true` and sourced from "title"/,
      ],
      [
        "localization",
        field.slug({ generated: true, localized: true }),
        { localization: { defaultLocale: "en" } },
        /is `generated: true` and `localized: true`/,
      ],
    ])("rejects a generated slug with %s", (_label, slug, extra, message) => {
      expect(() =>
        define({
          fields: { title: field.text({ required: true }), slug },
          ...extra,
        }),
      ).toThrow(message);
    });

    it("rejects a source that does not exist", () => {
      expect(() => defineSlug(field.slug({ source: "nope" }))).toThrow(
        /sourced from "nope", which is not a field/,
      );
    });

    it.each([
      ["views", "number"],
      ["body", "textarea"],
    ])("rejects the non-text source %s", source => {
      expect(() => defineSlug(field.slug({ source }))).toThrow(
        /can only be derived from a text field/,
      );
    });

    it("rejects a source pointing at another slug", () => {
      expect(() =>
        defineSlug(field.slug({ source: "permalink" }), {
          permalink: field.slug(),
        }),
      ).toThrow(/can only be derived from a text field/);
    });

    it("rejects a non-positive maxLength", () => {
      expect(() =>
        defineSlug(field.slug({ maxLength: 0, source: "title" })),
      ).toThrow(/must be positive/);
    });

    it("is not searchable by default", () => {
      expect(
        defineSlug(field.slug({ source: "title" })).admin.list.searchableFields,
      ).toEqual(["title", "body"]);
    });

    it("can be searched when asked for explicitly", () => {
      expect(
        define({
          fields: {
            title: field.text({ required: true }),
            slug: field.slug({ source: "title" }),
          },
          admin: { list: { searchableFields: ["title", "slug"] } },
        }).admin.list.searchableFields,
      ).toEqual(["title", "slug"]);
    });

    it("is never picked as the default title field", () => {
      // A URL segment is a poor thing to show in a toast or a relation picker.
      expect(
        define({
          fields: {
            slug: field.slug(),
            title: field.text({ required: true }),
          },
        }).admin.titleField,
      ).toBe("title");
    });

    it("can be the title field when asked for explicitly", () => {
      expect(
        define({
          fields: {
            title: field.text({ required: true }),
            slug: field.slug({ source: "title" }),
          },
          admin: { titleField: "slug" },
        }).admin.titleField,
      ).toBe("slug");
    });
  });

  describe("indexes", () => {
    it("expands the automatic indexes onto the definition", () => {
      expect(
        define({
          fields: { title: field.text({ required: true, unique: true }) },
        }).indexes,
      ).toEqual([
        { name: "test_widgets_title_key", on: ["title"], unique: true },
        {
          name: "test_widgets_created_at_idx",
          on: ["createdAt"],
          unique: false,
        },
        {
          name: "test_widgets_updated_at_idx",
          on: ["updatedAt"],
          unique: false,
        },
      ]);
    });

    it("rejects an index on an unknown column", () => {
      expect(() => define({ indexes: [{ on: ["nope"] }] })).toThrow(
        /unknown field "nope"/,
      );
    });
  });

  describe("admin defaults", () => {
    const definition = define({
      fields: {
        title: field.text({ required: true }),
        body: field.textarea({ nullable: true }),
        views: field.number({ integer: true, defaultValue: 0 }),
      },
    });

    it("defaults searchable fields to every text and textarea field", () => {
      expect(definition.admin.list.searchableFields).toEqual(["title", "body"]);
    });

    it("defaults the title field to the first text field", () => {
      expect(definition.admin.titleField).toBe("title");
    });

    it("defaults the form to every field in declaration order", () => {
      expect(definition.admin.form.fields).toEqual(["title", "body", "views"]);
    });

    it("derives the permission module from the id", () => {
      // The id, because a permission module is written into every role that
      // grants it - a display name would move those grants when somebody
      // reworded a heading, and a display name is a translation now anyway.
      expect(define().permissionModule).toBe("widget");
      expect(define({ id: "example.kb.article" }).permissionModule).toBe(
        "kb_article",
      );
    });

    it("prefers an explicit permission module", () => {
      expect(
        define({ admin: { permissionModule: "kb_articles" } }).permissionModule,
      ).toBe("kb_articles");
    });

    it("derives the admin path from the id", () => {
      expect(define().admin.path).toBe("test/widget");
      expect(define({ id: "example.kb.article" }).admin.path).toBe(
        "example/kb/article",
      );
    });

    it("prefers an explicit admin path", () => {
      expect(define({ admin: { path: "blog/articles" } }).admin.path).toBe(
        "blog/articles",
      );
    });

    it.each([
      ["a leading slash", "/blog/articles"],
      ["a trailing slash", "blog/articles/"],
      ["an empty segment", "blog//articles"],
      ["an uppercase segment", "blog/Articles"],
      ["an underscore", "blog/blog_articles"],
      ["a dotted segment", "blog.articles"],
      ["a segment opening with a digit", "blog/2articles"],
    ])("rejects an admin path with %s", (_name, path) => {
      expect(() => define({ admin: { path } })).toThrow(/admin\.path/);
    });

    it.each(["blog/create", "blog/edit"])(
      "rejects the admin path %s, which a form page already answers to",
      path => {
        expect(() => define({ admin: { path } })).toThrow(/admin\.path/);
      },
    );

    it("still allows an id whose derived path ends in a form segment", () => {
      expect(define({ id: "blog.post.create" }).admin.path).toBe(
        "blog/post/create",
      );
    });
  });

  describe("admin form presentation", () => {
    it("defaults create and edit to the dialog", () => {
      const dialog = define();

      expect(dialog.admin.create.mode).toBe("dialog");
      expect(dialog.admin.edit.mode).toBe("dialog");
    });

    it("takes page mode for create and edit independently", () => {
      const pageCreate = define({ admin: { create: { mode: "page" } } });
      const pageEdit = define({ admin: { edit: { mode: "page" } } });

      expect(pageCreate.admin.create.mode).toBe("page");
      expect(pageCreate.admin.edit.mode).toBe("dialog");
      expect(pageEdit.admin.create.mode).toBe("dialog");
      expect(pageEdit.admin.edit.mode).toBe("page");
    });

    it.each(["create", "edit"] as const)("rejects an unknown %s mode", key => {
      expect(() =>
        define({
          admin: {
            // Only reachable from JavaScript, or from a value that widened
            // upstream - the type refuses it outright.
            [key]: { mode: "drawer" as unknown as "dialog" },
          },
        }),
      ).toThrow(ContentEngineError);
    });
  });

  describe("admin form sections", () => {
    const sectioned = (
      sections: { fields: string[]; name: string }[],
      fields?: string[],
    ) =>
      define({
        fields: {
          title: field.text({ required: true }),
          body: field.textarea({ nullable: true }),
          views: field.number({ integer: true, defaultValue: 0 }),
        },
        admin: {
          form: { sections, ...(fields ? { fields } : {}) },
        },
      });

    it("defaults to no sections, which is one flat form", () => {
      expect(define().admin.form.sections).toEqual([]);
    });

    it("keeps the sections, in order, with their fields", () => {
      expect(
        sectioned([
          { fields: ["title"], name: "general" },
          { fields: ["body", "views"], name: "details" },
        ]).admin.form.sections,
      ).toEqual([
        { fields: ["title"], name: "general" },
        { fields: ["body", "views"], name: "details" },
      ]);
    });

    it("takes the field list from the sections, in their order", () => {
      // The sections *are* the form, so a field in no section is not on it -
      // and the order the sections give wins over the declaration order.
      expect(
        sectioned([
          { fields: ["views"], name: "stats" },
          { fields: ["title"], name: "general" },
        ]).admin.form.fields,
      ).toEqual(["views", "title"]);
    });

    it("rejects an unknown field", () => {
      expect(() => sectioned([{ fields: ["nope"], name: "general" }])).toThrow(
        /unknown field "nope"/,
      );
    });

    it("rejects declaring fields and sections together", () => {
      // Two answers to "which fields, in what order" that can disagree.
      expect(() =>
        sectioned([{ fields: ["title"], name: "general" }], ["body"]),
      ).toThrow(/both `fields` and `sections`/);
    });

    it("rejects one field in two sections", () => {
      // Rendered twice it would submit two values for one column.
      expect(() =>
        sectioned([
          { fields: ["title"], name: "general" },
          { fields: ["title"], name: "details" },
        ]),
      ).toThrow(/places "title" in both "general" and "details"/);
    });

    it("rejects two sections with one name", () => {
      expect(() =>
        sectioned([
          { fields: ["title"], name: "general" },
          { fields: ["body"], name: "general" },
        ]),
      ).toThrow(/declares "general" twice/);
    });

    it("rejects an empty section", () => {
      expect(() => sectioned([{ fields: [], name: "general" }])).toThrow(
        /lists no fields/,
      );
    });

    it.each(["General", "1st", "general-info", "general.info", ""])(
      "rejects the section name %s, which cannot be a message key",
      name => {
        expect(() => sectioned([{ fields: ["title"], name }])).toThrow(
          ContentEngineError,
        );
      },
    );
  });

  describe("admin validation", () => {
    it("accepts a to-many user or relation field as a list column", () => {
      expect(
        define({
          fields: {
            title: field.text({ required: true }),
            authors: field.user({ multiple: true, ordered: true }),
            tags: field.relation({
              multiple: true,
              target: () => testCategoryContentType,
            }),
          },
          admin: { list: { columns: ["title", "authors", "tags"] } },
        }).admin.list.columns,
      ).toEqual(["title", "authors", "tags"]);
    });

    it("still refuses a to-many user field as the title", () => {
      expect(() =>
        define({
          fields: {
            title: field.text({ required: true }),
            authors: field.user({ multiple: true }),
          },
          admin: { titleField: "authors" },
        }),
      ).toThrow(/not one column on the base table/);
    });

    describe("list.thumbnailField", () => {
      const withCover = (
        admin: Parameters<typeof defineContentType>[0]["admin"],
        cover = field.file({ maxBytes: 1024 }),
      ) =>
        define({
          fields: {
            title: field.text({ required: true }),
            body: field.textarea({ nullable: true }),
            cover,
          },
          admin,
        });

      it("resolves a single file field drawn beside the title", () => {
        expect(
          withCover({
            titleField: "title",
            list: { columns: ["title"], thumbnailField: "cover" as never },
          }).admin.list.thumbnailField,
        ).toBe("cover");
      });

      it("defaults to none", () => {
        expect(withCover({}).admin.list.thumbnailField).toBeNull();
      });

      it("refuses a gallery", () => {
        expect(() =>
          withCover(
            {
              titleField: "title",
              list: { columns: ["title"], thumbnailField: "cover" as never },
            },
            field.file({ maxBytes: 1024, multiple: true }) as never,
          ),
        ).toThrow(/not a shared single `field.file\(\)`/);
      });

      it("refuses a field that is not a file", () => {
        expect(() =>
          withCover({
            titleField: "title",
            list: { columns: ["title"], thumbnailField: "body" as never },
          }),
        ).toThrow(/not a shared single `field.file\(\)`/);
      });

      it("refuses a list without the title column", () => {
        expect(() =>
          withCover({
            titleField: "title",
            list: { columns: ["body"], thumbnailField: "cover" as never },
          }),
        ).toThrow(/is not one of admin.list.columns/);
      });
    });

    it("rejects a searchable field that is not text-like", () => {
      expect(() =>
        define({
          fields: {
            title: field.text({ required: true }),
            views: field.number({ integer: true, defaultValue: 0 }),
          },
          admin: { list: { searchableFields: ["views"] } },
        }),
      ).toThrow(/not a text, textarea or slug field/);
    });

    it.each([
      ["list.columns", { list: { columns: ["nope"] } }],
      ["list.orderableFields", { list: { orderableFields: ["nope"] } }],
      ["form.fields", { form: { fields: ["nope"] } }],
      ["titleField", { titleField: "nope" }],
    ])("rejects an unknown field in admin.%s", (_name, adminOverrides) => {
      expect(() => define({ admin: { ...adminOverrides } })).toThrow(
        /unknown field "nope"/,
      );
    });

    it("rejects a defaultOrderBy that is not allowlisted", () => {
      expect(() =>
        define({
          fields: {
            title: field.text({ required: true }),
            views: field.number({ integer: true, defaultValue: 0 }),
          },
          admin: { list: { defaultOrderBy: "views" } },
        }),
      ).toThrow(/not in admin.list.orderableFields/);
    });

    it("allows a system column as defaultOrderBy without allowlisting it", () => {
      expect(() =>
        define({ admin: { list: { defaultOrderBy: "createdAt" } } }),
      ).not.toThrow();
    });

    it("rejects an index over an unknown column", () => {
      expect(() => define({ indexes: [{ on: ["nope"] }] })).toThrow(
        /indexes references unknown field "nope"/,
      );
    });

    it("allows an index over a system column", () => {
      expect(() =>
        define({ indexes: [{ on: ["title", "createdAt"] }] }),
      ).not.toThrow();
    });
  });

  describe("editorial", () => {
    type Overrides = NonNullable<Parameters<typeof define>[0]>;

    const editorialDefine = (
      editorial: Overrides["editorial"],
      overrides: Overrides = {},
    ) => define({ editorial, ...overrides });

    const publishable = {
      publication: true as const,
      publicApi: {
        path: "widgets",
        fields: ["title", "slug"],
      } as const,
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
      },
    };

    describe("defaults", () => {
      it("resolves to disabled when omitted", () => {
        expect(define().editorial).toEqual({
          enabled: false,
          preview: {
            enabled: false,
            expiresInMinutes: CONTENT_PREVIEW_DEFAULT_TTL_MINUTES,
            pathTemplate: null,
          },
          revisions: { retention: CONTENT_REVISION_DEFAULT_RETENTION },
          scheduling: { enabled: false },
        });
      });

      it("fills in the defaults when opted in with nothing else", () => {
        expect(editorialDefine(true).editorial).toEqual({
          enabled: true,
          preview: {
            enabled: false,
            expiresInMinutes: CONTENT_PREVIEW_DEFAULT_TTL_MINUTES,
            pathTemplate: null,
          },
          revisions: { retention: CONTENT_REVISION_DEFAULT_RETENTION },
          scheduling: { enabled: false },
        });
      });

      it("keeps a declared retention", () => {
        expect(
          editorialDefine({ revisions: { retention: 5 } }).editorial.revisions
            .retention,
        ).toBe(5);
      });
    });

    describe("retention validation", () => {
      it.each([0, -1, 501, 1.5])("rejects a retention of %s", retention => {
        expect(() => editorialDefine({ revisions: { retention } })).toThrow(
          ContentEngineError,
        );
      });

      it.each([CONTENT_REVISION_MIN_RETENTION, CONTENT_REVISION_MAX_RETENTION])(
        "accepts the boundary %s",
        retention => {
          expect(() =>
            editorialDefine({ revisions: { retention } }),
          ).not.toThrow();
        },
      );
    });

    describe("preview", () => {
      const withPreview = (
        preview:
          | true
          | {
              expiresInMinutes?: number;
              pathTemplate?: string;
            },
      ): ReturnType<typeof define> => editorialDefine({ preview }, publishable);

      it("needs a public API", () => {
        expect(() =>
          editorialDefine({ preview: true }, { publication: true }),
        ).toThrow(/needs `publicApi/);
      });

      it("resolves its defaults", () => {
        expect(withPreview(true).editorial.preview).toEqual({
          enabled: true,
          expiresInMinutes: CONTENT_PREVIEW_DEFAULT_TTL_MINUTES,
          pathTemplate: null,
        });
      });

      it.each([0, 1441, 2.5])("rejects a TTL of %s minutes", value => {
        expect(() => withPreview({ expiresInMinutes: value })).toThrow(
          ContentEngineError,
        );
      });

      it.each([
        ["widgets/preview/{token}", "no leading slash"],
        ["/widgets/preview", "no placeholder"],
        ["/widgets/{token}/{token}", "two placeholders"],
        ["/widgets/{id}/{token}", "an unsupported placeholder"],
        ["/widgets//preview/{token}", "an empty segment"],
        ["/widgets/../{token}", "a traversal"],
        ["/widgets/pre view/{token}", "whitespace"],
      ])("rejects the pathTemplate %s (%s)", pathTemplate => {
        expect(() => withPreview({ pathTemplate })).toThrow(ContentEngineError);
      });

      it("accepts a well-formed pathTemplate", () => {
        expect(
          withPreview({ pathTemplate: "/widgets/preview/{token}" }).editorial
            .preview.pathTemplate,
        ).toBe("/widgets/preview/{token}");
      });
    });

    describe("scheduling", () => {
      it("needs publication", () => {
        expect(() => editorialDefine({ scheduling: true })).toThrow(
          /needs `publication/,
        );
      });

      it("is enabled alongside publication", () => {
        expect(
          editorialDefine({ scheduling: true }, { publication: true }).editorial
            .scheduling.enabled,
        ).toBe(true);
      });
    });

    describe("reserved field name", () => {
      const versionField = {
        title: field.text({ required: true }),
        version: field.number({ integer: true, defaultValue: 0 }),
      };

      it("rejects a field called `version` once enabled", () => {
        expect(() => editorialDefine(true, { fields: versionField })).toThrow(
          /generated by `editorial`/,
        );
      });

      it("allows it when editorial is omitted", () => {
        expect(() => define({ fields: versionField })).not.toThrow();
      });
    });

    it("rejects a content type id too long to store on a revision", () => {
      expect(() =>
        editorialDefine(true, {
          id: `test.${"a".repeat(100)}`,
          tableName: "test_long_id",
        }),
      ).toThrow(/limit for a revision/);
    });

    describe("addressable column", () => {
      it("accepts `version` in the admin list once enabled", () => {
        expect(
          editorialDefine(true, {
            admin: { list: { columns: ["title", "version"] } },
          }).admin.list.columns,
        ).toEqual(["title", "version"]);
      });

      it("rejects it when editorial is off", () => {
        expect(() =>
          define({ admin: { list: { columns: ["title", "version"] } } }),
        ).toThrow(/unknown field "version"/);
      });

      it("accepts an index over it once enabled", () => {
        expect(() =>
          editorialDefine(true, { indexes: [{ on: ["version"] }] }),
        ).not.toThrow();
      });
    });
  });

  describe("option shapes", () => {
    const publicSlug = {
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
      },
      publication: true,
      publicApi: { path: "widgets", fields: ["title", "slug"] },
    } as const;

    it("turns a block on with `true`", () => {
      const definition = define({
        ...publicSlug,
        delivery: true,
        editorial: { preview: true, scheduling: true },
      });

      expect(definition.publication.enabled).toBe(true);
      expect(definition.editorial.enabled).toBe(true);
      expect(definition.editorial.preview.enabled).toBe(true);
      expect(definition.editorial.scheduling.enabled).toBe(true);
      expect(definition.delivery.enabled).toBe(true);
    });

    it("turns a block on by its options object alone", () => {
      const definition = define({
        ...publicSlug,
        delivery: { sitemap: { priority: 0.5 } },
      });

      expect(definition.publicApi.enabled).toBe(true);
      expect(definition.delivery.sitemap).toEqual({
        changeFrequency: null,
        enabled: true,
        priority: 0.5,
      });
    });

    it("keeps a block off with `false`", () => {
      const definition = define({
        ...publicSlug,
        delivery: false,
        editorial: false,
        search: false,
      });

      expect(definition.editorial.enabled).toBe(false);
      expect(definition.delivery.enabled).toBe(false);
      expect(definition.search.enabled).toBe(false);
    });

    it("hides the sidebar entry with `navigation: false`", () => {
      expect(
        define({ admin: { navigation: false } }).admin.navigation.enabled,
      ).toBe(false);
    });

    it.each([
      ["editorial", { editorial: { enabled: false } }],
      ["editorial.preview", { editorial: { preview: { enabled: true } } }],
      [
        "publicApi",
        { publicApi: { enabled: true, path: "w", fields: ["slug"] } },
      ],
      ["admin.navigation", { admin: { navigation: { enabled: false } } }],
    ])("refuses the removed `%s.enabled` key", (name, overrides) => {
      expect(() => define({ ...publicSlug, ...overrides } as never)).toThrow(
        `${name}.enabled is not an option`,
      );
    });

    it("keeps live editing off until `liveEditing` opts in", () => {
      expect(define({ editorial: true }).liveEditing.enabled).toBe(false);
      expect(
        defineContentType({
          id: "test.live",
          tableName: "test_live",
          fields: { title: field.text({ required: true }) },
          editorial: true,
          liveEditing: true,
        }).liveEditing.enabled,
      ).toBe(true);
    });

    it("refuses `liveEditing` without `editorial`", () => {
      expect(() => define({ liveEditing: true } as never)).toThrow(
        /liveEditing needs `editorial`/,
      );
    });

    it("refuses an options object for `liveEditing`", () => {
      expect(() =>
        define({ editorial: true, liveEditing: {} } as never),
      ).toThrow(/liveEditing is `true` or `false`/);
    });

    it("refuses an options object for `publication`", () => {
      expect(() => define({ publication: {} } as never)).toThrow(
        /publication is `true` or `false`/,
      );
    });
  });

  describe("follow", () => {
    const publicApi = {
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
      },
      publication: true,
      publicApi: { path: "widgets", fields: ["title", "slug"] },
    } as const;

    it.each([
      ["omitted", {}, false],
      ["`false`", { follow: false }, false],
      ["`true`", { follow: true }, true],
    ] as const)("resolves %s", (_, overrides, enabled) => {
      expect(define({ ...overrides, ...publicApi }).follow).toEqual({
        enabled,
      });
    });

    it("refuses `follow` without `publicApi`", () => {
      expect(() => define({ follow: true })).toThrow(
        /follow needs `publicApi`/,
      );
    });

    it("refuses a `follow` that is not a boolean", () => {
      expect(() => define({ follow: {}, ...publicApi } as never)).toThrow(
        /follow is `true` or `false`/,
      );
    });
  });

  describe("bookmarks", () => {
    const linked = {
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
        cover: field.file({ maxBytes: 1024 }),
        secret: field.text({ nullable: true }),
      },
      publication: true,
      publicApi: { path: "widgets", fields: ["title", "slug", "cover"] },
      delivery: { path: "/widgets/:slug", seo: { titleField: "title" } },
    } as const;

    it.each([
      ["omitted", {}],
      ["`false`", { bookmarks: false }],
    ] as const)("is off when %s", (_, overrides) => {
      expect(define({ ...linked, ...overrides }).bookmarks).toEqual({
        enabled: false,
      });
    });

    it("takes the title from delivery and links through it", () => {
      expect(define({ ...linked, bookmarks: true }).bookmarks).toEqual({
        enabled: true,
        imageField: null,
        pathTemplate: null,
        titleField: "title",
      });
    });

    it("keeps an explicit projection for a type without delivery", () => {
      const { delivery: _delivery, ...withoutDelivery } = linked;

      expect(
        define({
          ...withoutDelivery,
          bookmarks: {
            imageField: "cover",
            pathTemplate: "/widgets/{slug}",
            titleField: "title",
          },
        }).bookmarks,
      ).toEqual({
        enabled: true,
        imageField: "cover",
        pathTemplate: "/widgets/{slug}",
        titleField: "title",
      });
    });

    it.each([
      [
        "without `publicApi`",
        { bookmarks: true },
        /bookmarks needs `publicApi`/,
      ],
      [
        "without a link",
        {
          ...linked,
          delivery: undefined,
          admin: { titleField: "title" },
          bookmarks: true,
        },
        /bookmarks needs a link/,
      ],
      [
        "with a title readers cannot read",
        { ...linked, bookmarks: { titleField: "secret" } },
        /not in publicApi.fields/,
      ],
      [
        "with a title that is not text",
        { ...linked, bookmarks: { titleField: "cover" } },
        /not a `field.text\(\)`/,
      ],
      [
        "with a thumbnail that is not a file",
        { ...linked, bookmarks: { imageField: "title" } },
        /not a shared single `field.file\(\)`/,
      ],
      [
        "with a path template without one {slug}",
        { ...linked, bookmarks: { pathTemplate: "/widgets" } },
        /exactly one \{slug\}/,
      ],
      [
        "with an unknown option",
        { ...linked, bookmarks: { folder: "x" } },
        /bookmarks has no option "folder"/,
      ],
      [
        "that is not a boolean or an object",
        { ...linked, bookmarks: "yes" },
        /bookmarks is `true`, `false` or/,
      ],
    ] as const)("refuses `bookmarks` %s", (_, overrides, message) => {
      expect(() => define(overrides as never)).toThrow(message);
    });

    it("refuses a path template on a localized type", () => {
      expect(() =>
        define({
          fields: {
            title: field.text({ localized: true, required: true }),
            slug: field.slug({ localized: true, source: "title" }),
          },
          localization: { defaultLocale: "en" },
          publication: true,
          publicApi: { path: "widgets", fields: ["title", "slug"] },
          bookmarks: { pathTemplate: "/widgets/{slug}" },
        } as never),
      ).toThrow(/cannot link a localized content type/);
    });
  });

  describe("autoTranslate", () => {
    const LOCALIZED = {
      localization: { defaultLocale: "en", fallback: "default" },
    } as const;

    const translatable = (
      overrides: Partial<Parameters<typeof defineContentType>[0]> = LOCALIZED,
    ) => {
      const localized = overrides.localization !== undefined;

      return define({
        fields: {
          title: field.text({ localized, required: true }),
          slug: field.slug({ localized, source: "title" }),
          summary: field.richText({ localized, required: true }),
          body: field.richText({ required: true }),
        },
        publication: true,
        publicApi: {
          path: "widgets",
          fields: ["id", "title", "slug", "summary", "body"],
        },
        autoTranslate: { fields: ["summary", "body"] },
        ...overrides,
      } as never);
    };

    it.each<
      [string, Partial<Parameters<typeof defineContentType>[0]>, boolean]
    >([
      ["a localized content type with a default fallback", LOCALIZED, true],
      ["a content type that is not localized", {}, false],
    ])(
      "marks which fields are localized on %s",
      (_case, overrides, summary) => {
        expect(
          translatable(overrides).autoTranslate.fields.map(entry => [
            entry.name,
            entry.localized,
          ]),
        ).toEqual([
          ["summary", summary],
          ["body", false],
        ]);
      },
    );

    it.each<[string, Partial<Parameters<typeof defineContentType>[0]>, RegExp]>(
      [
        [
          "a localized field without a default-language fallback",
          { localization: { defaultLocale: "en", fallback: "none" } },
          /is localized, which needs `localization.fallback: "default"`/,
        ],
        [
          "public fields without `id`",
          {
            ...LOCALIZED,
            publicApi: {
              path: "widgets",
              fields: ["title", "slug", "summary", "body"],
            },
          },
          /needs `id` in publicApi.fields/,
        ],
        [
          "a field that is neither rich text nor text",
          { ...LOCALIZED, autoTranslate: { fields: ["slug" as never] } },
          /autoTranslate field "slug" must be a richText or text field/,
        ],
      ],
    )("refuses %s", (_case, overrides, message) => {
      expect(() => translatable(overrides)).toThrow(message);
    });
  });
});

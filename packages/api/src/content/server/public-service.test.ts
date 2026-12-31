import type { Context } from "hono";

import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  testCategoryContentType,
  testHideableNoteContentType,
  testLocalizedPageContentType,
  testPostContentType,
} from "@/tests/content-fixtures";

import { ContentEngineError } from "../errors";
import { createContentReferences } from "./content-references";
import { createContentModel } from "./model";
import { readablePublicContentIds } from "./reaction-target";

const categories = createContentModel(testCategoryContentType);
const posts = createContentModel(testPostContentType, {
  references: { category: () => categories.table.id },
});

const dialect = new PgDialect();

interface RecordedCall {
  arg: unknown;
  op: string;
}

/** The same chainable Drizzle stand-in `service.test.ts` uses. */
const createDbMock = (results: unknown[][]) => {
  const calls: RecordedCall[] = [];
  const queue = [...results];

  const chain = (rows: unknown[]) => {
    const record = (op: string, arg: unknown) => {
      calls.push({ arg, op });

      return builder;
    };

    const builder = {
      $dynamic: () => builder,
      from: (value: unknown) => record("from", value),
      leftJoin: (value: unknown) => record("leftJoin", value),
      limit: (value: unknown) => record("limit", value),
      offset: (value: unknown) => record("offset", value),
      orderBy: (value: unknown) => record("orderBy", value),
      then: async <TResult>(resolve: (rows: unknown[]) => TResult) =>
        Promise.resolve(rows).then(resolve),
      where: (value: unknown) => record("where", value),
    };

    return builder;
  };

  const c = {
    get: (key: string) =>
      key === "db"
        ? {
            select: (arg: unknown) => {
              // EXISTS builds a nested statement, never a separate DB call.
              if (arg && typeof arg === "object" && "one" in arg)
                return chain([]);

              calls.push({ arg, op: "select" });

              return chain(queue.shift() ?? []);
            },
          }
        : undefined,
  } as Context;

  return { c, calls };
};

const opsOf = (calls: RecordedCall[], op: string) =>
  calls.filter(call => call.op === op).map(call => call.arg);

/** The compiled SQL of the last `where` the service handed Drizzle. */
const lastWhere = (calls: RecordedCall[]) => {
  const wheres = opsOf(calls, "where");
  const condition = wheres.at(-1);
  if (!condition) throw new Error("Expected a where clause.");

  return dialect.sqlToQuery(condition as never);
};

const publicService = (results: unknown[][]) => {
  const { c, calls } = createDbMock(results);
  const service = posts.publicService?.(c);
  if (!service) throw new Error("Expected a public service.");

  return { calls, service };
};

const storedRow = {
  category: 3,
  excerpt: "Prose",
  id: 12,
  publishedAt: new Date("2026-08-01T09:00:00.000Z"),
  slug: "hello-world",
  title: "Hello world",
};

describe("model.publicService", () => {
  it("exists only for a content type with a public API", () => {
    expect(posts.publicService).toBeDefined();
    expect(categories.publicService).toBeUndefined();
  });

  it("has no write methods at all", () => {
    const { service } = publicService([]);

    for (const method of [
      "create",
      "update",
      "delete",
      "publish",
      "unpublish",
      "options",
    ]) {
      expect(service).not.toHaveProperty(method);
    }

    expect(Object.keys(service).sort()).toEqual([
      "findById",
      "findBySlug",
      "findMany",
      "findManyByIds",
      "findReadableIds",
    ]);
  });
});

describe("batch visibility and projection", () => {
  const localized = createContentModel(testLocalizedPageContentType);
  const languages = [
    { code: "en", id: 1, isDefault: true },
    { code: "pl", id: 2, isDefault: false },
  ];

  it("keeps each translation’s served locale and restricts projected fields", async () => {
    const { c } = createDbMock([
      languages,
      [
        { _languageId: 2, id: 11, title: "Witaj" },
        { _languageId: 1, id: 12, title: "Hello" },
      ],
    ]);
    const service = localized.publicService?.(c);

    expect(
      await service?.findManyByIds?.([11, 12], {
        locale: "pl",
        select: ["title", "id", "status"],
      }),
    ).toEqual([
      { locale: "pl", title: "Witaj" },
      { locale: "en", title: "Hello" },
    ]);
  });

  it("filters a batch even when public fields omit id, without reading bodies", async () => {
    const { c, calls } = createDbMock([languages, [{ id: 12 }]]);

    expect(
      await readablePublicContentIds(c, localized, [11, 12], "pl"),
    ).toEqual(new Set(["12"]));
    expect(
      opsOf(calls, "from").filter(table => table === localized.table),
    ).toHaveLength(1);
    expect(opsOf(calls, "select").at(-1)).toEqual({ id: localized.columns.id });
  });

  it("does not read records when the requested locale is unknown", async () => {
    const { c, calls } = createDbMock([languages]);
    const service = localized.publicService?.(c);

    expect(await service?.findManyByIds?.([1, 2], { locale: "fr" })).toEqual(
      [],
    );
    expect(opsOf(calls, "from")).not.toContain(localized.table);
  });

  it("does not widen the public allowlist on a plain batch", async () => {
    const { service } = publicService([[storedRow]]);

    expect(
      await service.findManyByIds?.([12], { select: ["title", "status"] }),
    ).toEqual([{ title: "Hello world" }]);
  });
});

describe("the published invariant", () => {
  const PREDICATE =
    '(("test_posts"."status" = $1) and (("test_posts"."publishedAt" is not null)) and ("test_posts"."publishedAt" <= now()))';

  it("is applied by findBySlug", async () => {
    const { calls, service } = publicService([[storedRow]]);

    await service.findBySlug("hello-world");

    const { params, sql } = lastWhere(calls);
    expect(sql).toContain(PREDICATE);
    expect(sql).toContain('"test_posts"."slug" = ');
    expect(params).toEqual(["published", "hello-world"]);
  });

  it("is applied by findById", async () => {
    const { calls, service } = publicService([[storedRow]]);

    await service.findById(12);

    expect(lastWhere(calls).sql).toContain(PREDICATE);
    expect(lastWhere(calls).sql).toContain('"test_posts"."id" = ');
  });

  it("is applied by findMany", async () => {
    // A count query, then the page itself.
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany();

    const wheres = opsOf(calls, "where");
    expect(wheres).toHaveLength(2);
    for (const condition of wheres) {
      expect(dialect.sqlToQuery(condition as never).sql).toContain(PREDICATE);
    }
  });

  it("cannot be turned off by a caller", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ filters: { category: 3 } });

    const combined = opsOf(calls, "where")
      .map(condition => dialect.sqlToQuery(condition as never).sql)
      .join(" ");
    expect(combined).toContain(PREDICATE);
  });
});

describe("projection", () => {
  it("selects only the allowlisted columns, plus id for the cursor", async () => {
    const { calls, service } = publicService([[storedRow]]);

    await service.findBySlug("hello-world");

    expect(Object.keys(opsOf(calls, "select")[0] as object).sort()).toEqual([
      "category",
      "excerpt",
      "id",
      "publishedAt",
      "slug",
      "title",
    ]);
  });

  it("never selects a private column", async () => {
    const { calls, service } = publicService([[storedRow]]);

    await service.findBySlug("hello-world");

    const selected = Object.keys(opsOf(calls, "select")[0] as object);
    expect(selected).not.toContain("views");
    expect(selected).not.toContain("author");
    expect(selected).not.toContain("status");
  });

  it("returns exactly the allowlisted keys", async () => {
    const { service } = publicService([[storedRow]]);

    const row = await service.findBySlug("hello-world");

    expect(Object.keys(row ?? {}).sort()).toEqual([
      "category",
      "excerpt",
      "publishedAt",
      "slug",
      "title",
    ]);
  });

  it("drops the cursor id, which the allowlist does not name", async () => {
    // The one column fetched beyond the allowlist, for the cursor.
    const { service } = publicService([[storedRow]]);

    expect(await service.findBySlug("hello-world")).not.toHaveProperty("id");
  });

  it("projects a relation down to an identifier", async () => {
    const { service } = publicService([[storedRow]]);

    expect(await service.findBySlug("hello-world")).toMatchObject({
      category: { id: 3 },
    });
  });

  it("puts no label on a relation", async () => {
    // The target's `admin.titleField` is admin metadata, from a row that may be
    // a draft.
    const row = await publicService([[storedRow]]).service.findBySlug("x");

    expect(row?.category).toEqual({ id: 3 });
    expect(row?.category).not.toHaveProperty("label");
  });

  it("joins nothing at all", async () => {
    const { calls, service } = publicService([[storedRow]]);

    await service.findBySlug("hello-world");

    // No target table is read, so no target column can be selected by mistake.
    expect(opsOf(calls, "leftJoin")).toHaveLength(0);
  });

  it("never selects the target's title column", async () => {
    const { calls, service } = publicService([[storedRow]]);

    await service.findBySlug("hello-world");

    const selected = Object.keys(opsOf(calls, "select")[0] as object);
    expect(selected.some(name => name.startsWith("label__"))).toBe(false);
  });

  it("keeps a nullable relation null", async () => {
    const { service } = publicService([[{ ...storedRow, category: null }]]);

    expect((await service.findBySlug("hello-world"))?.category).toBeNull();
  });

  it("returns null for a missing row", async () => {
    const { service } = publicService([[]]);

    await expect(service.findBySlug("nope")).resolves.toBeNull();
  });
});

describe("filters", () => {
  it("accepts a configured filterable field", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ filters: { category: 3 } });

    const combined = opsOf(calls, "where")
      .map(condition => dialect.sqlToQuery(condition as never))
      .find(query => query.sql.includes('"test_posts"."category" = '));
    expect(combined?.params).toContain(3);
  });

  it("rejects a field that is exposed but not filterable", async () => {
    const { service } = publicService([[{ count: 0 }], []]);

    // `title` is public, but not in `filterableFields`.
    await expect(
      service.findMany({ filters: { title: "Hello" } }),
    ).rejects.toThrow(/Filter "title" is not in the allowlist/);
  });

  it("rejects a private field", async () => {
    const { service } = publicService([[{ count: 0 }], []]);

    await expect(
      service.findMany({
        filters: { views: 10 } as never,
      }),
    ).rejects.toBeInstanceOf(ContentEngineError);
  });

  it("rejects the publication status, so drafts cannot be asked for", async () => {
    const { service } = publicService([[{ count: 0 }], []]);

    await expect(
      service.findMany({ filters: { status: "draft" } as never }),
    ).rejects.toThrow(/not in the allowlist/);
  });
});

describe("search", () => {
  it("scans only the configured searchable columns", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ query: { search: "hello" } });

    const combined = opsOf(calls, "where")
      .map(condition => dialect.sqlToQuery(condition as never).sql)
      .join(" ");
    expect(combined).toContain('"test_posts"."title" ilike');
    expect(combined).toContain('"test_posts"."excerpt" ilike');
    // A private column cannot be probed by searching for it either.
    expect(combined).not.toContain('"test_posts"."views"');
  });

  it("escapes the wildcards", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ query: { search: "100%" } });

    const params = opsOf(calls, "where").flatMap(
      condition => dialect.sqlToQuery(condition as never).params,
    );
    expect(params).toContain("%100\\%%");
  });
});

describe("ordering", () => {
  const orderedBy = (calls: RecordedCall[]) =>
    dialect.sqlToQuery(opsOf(calls, "orderBy")[0] as never).sql;

  it("accepts a column from the public allowlist", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ orderBy: { column: "title", order: "asc" } });

    expect(orderedBy(calls)).toBe(
      '"test_posts"."title" asc, "test_posts"."id" asc',
    );
  });

  it("rejects a column the public allowlist does not name", async () => {
    const { service } = publicService([[{ count: 0 }], []]);

    // Orderable in the AdminCP, but the public list has its own, smaller list.
    await expect(
      service.findMany({ orderBy: { column: "createdAt" as never } }),
    ).rejects.toThrow(/Cannot order by "createdAt"/);
  });

  it("rejects a private column", async () => {
    const { service } = publicService([[{ count: 0 }], []]);

    await expect(
      service.findMany({ orderBy: { column: "views" as never } }),
    ).rejects.toThrow(/Cannot order by "views"/);
  });

  it("falls back to the configured default", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany();

    expect(orderedBy(calls)).toBe(
      '"test_posts"."publishedAt" desc, "test_posts"."id" desc',
    );
  });
});

describe("pagination", () => {
  it("caps the page size below the admin limit", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ query: { first: "500" } });

    // `withPagination` would otherwise clamp to 100 and ask for 101 rows.
    expect(opsOf(calls, "limit")[0]).toBe(51);
  });

  it("leaves a reasonable page size alone", async () => {
    const { calls, service } = publicService([[{ count: 0 }], []]);

    await service.findMany({ query: { first: "10" } });

    expect(opsOf(calls, "limit")[0]).toBe(11);
  });
});

describe("cross-plugin public projection", () => {
  it("omits unavailable links and restores order after one batch", async () => {
    const model = createContentModel(testHideableNoteContentType);
    const { c, calls } = createDbMock([
      [
        { id: 1, title: "First" },
        { id: 3, title: "Third" },
      ],
    ]);
    const refs = createContentReferences(c, [{ model, select: ["title"] }]);
    const targetType = model.definition.id;

    expect(
      await refs.expand([
        { targetType, targetKey: "3" },
        { targetType: "missing.type", targetKey: "1" },
        { targetType, targetKey: "2" },
        { targetType, targetKey: "1" },
        { targetType, targetKey: "3" },
      ]),
    ).toEqual([
      { targetType, targetKey: "3", fields: { title: "Third" } },
      { targetType, targetKey: "1", fields: { title: "First" } },
      { targetType, targetKey: "3", fields: { title: "Third" } },
    ]);
    expect(opsOf(calls, "select")).toHaveLength(1);
    expect(() =>
      createContentReferences(c, [{ model, select: ["status"] }]),
    ).toThrow(/public top-level fields/);
  });
});

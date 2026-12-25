import type { Context } from "hono";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import type { SearchQueryParams } from "@/models/search";

import { searchIndexFilters, searchTermRank } from "./search-filters";

const c = { get: () => undefined } as unknown as Context;

const render = (accessScopes?: null | string[]) => {
  const condition = searchIndexFilters(c, {
    accessScopes,
    includePrivate: true,
  });

  return condition ? new PgDialect().sqlToQuery(condition) : undefined;
};

describe("searchIndexFilters access scopes", () => {
  it.each([[["forum.forums:1", "blog.category:3"]], [[]]])(
    "keeps a row only when every scope it is filed in is in %j",
    allowed => {
      expect(render(allowed)).toEqual({
        params: [allowed],
        sql: '"core_search_index"."accessScopes" <@ $1::text[]',
        typings: undefined,
      });
    },
  );

  it.each([undefined, null])("adds no access filter for %s", allowed => {
    expect(render(allowed)).toBeUndefined();
  });
});

describe("the search term", () => {
  const query = (params: SearchQueryParams) => {
    const condition = searchIndexFilters(c, {
      includePrivate: true,
      term: "painted railings",
      ...params,
    });

    return new PgDialect().sqlToQuery(condition ?? sql``);
  };
  const TERM = "painted railings";

  it("is stemmed like the row it is compared with", () => {
    const { params, sql: text } = query({ languageCode: "en" });

    expect(params.slice(0, 6)).toEqual([
      "en",
      "english",
      TERM,
      "",
      "simple",
      TERM,
    ]);
    expect(text.replace(/[()]/g, "")).toContain(
      `"core_search_index"."languageCode" in $1 and "core_search_index"."search_vector" @@ websearch_to_tsquery$2::regconfig, $3 or "core_search_index"."languageCode" in $4 and "core_search_index"."search_vector" @@ websearch_to_tsquery$5::regconfig, $6`,
    );
  });

  it.each([undefined, "ja"])("is compared once for %s", languageCode => {
    const { params, sql: text } = query({ languageCode });

    expect(params.slice(0, 2)).toEqual(["simple", TERM]);
    expect(text.match(/websearch_to_tsquery/g)).toHaveLength(1);
  });

  it("is ranked with the config of each row's language", () => {
    const { params, sql: text } = new PgDialect().sqlToQuery(
      searchTermRank(
        {
          languageCode: "pl",
          languageFallbacks: [{ itemType: "blog.post", languageCode: "en" }],
        },
        TERM,
      ),
    );

    expect(params).toEqual([
      "",
      "simple",
      TERM,
      "en",
      "english",
      TERM,
      "polish",
      TERM,
    ]);
    expect(text).toMatch(/^CASE WHEN .+ WHEN .+ ELSE ts_rank\(.+\) END$/);
  });
});

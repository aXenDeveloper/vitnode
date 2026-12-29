import type { ContentRevisionMeta } from "@vitnode/api/content/revisions";

import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import {
  contentDeliveryQueryKey,
  contentHistoryQueryRoot,
} from "../content-query";
import {
  contentDeliveryLocaleQueryKey,
  contentDeliveryQueryOptions,
  contentHistoryListQueryKey,
  contentRevisionHistoryQueryOptions,
  contentRevisionQueryKey,
  contentRevisionQueryOptions,
  contentSchedulesQueryOptions,
  flattenContentRevisionPages,
  nextContentRevisionCursor,
} from "./editorial-query";

const isPrefixOf = (
  prefix: readonly unknown[],
  key: readonly unknown[],
): boolean =>
  prefix.length <= key.length &&
  prefix.every((segment, index) => Object.is(segment, key[index]));

const TYPE = "blog.post";
const ITEM = 42;

const revision = (id: number, version: number): ContentRevisionMeta =>
  ({ id, version }) as ContentRevisionMeta;

const page = (
  ids: number[],
  pageInfo: { endCursor: null | number; hasNextPage: boolean },
) => ({ edges: ids.map(id => revision(id, id)), pageInfo });

describe("history keys", () => {
  it("separates shared and translated histories even when revision ids overlap", async () => {
    const client = new QueryClient();
    const seen: (string | undefined)[] = [];
    for (const locale of ["en", "pl", undefined]) {
      await client.query({
        ...contentRevisionQueryOptions({
          contentTypeId: TYPE,
          itemId: ITEM,
          revisionId: 7,
          locale,
          getRevision: async (_type, _id, _revision, language) => {
            seen.push(language);
            return await Promise.resolve({});
          },
        }),
        staleTime: "static",
      });
    }
    expect(seen).toEqual(["en", "pl", undefined]);
  });

  it("hangs the timeline off the record's history root", () => {
    expect(
      isPrefixOf(
        contentHistoryQueryRoot(TYPE, ITEM),
        contentHistoryListQueryKey(TYPE, ITEM),
      ),
    ).toBe(true);
  });

  it("hangs one revision off the same root, so a restore expires both", () => {
    expect(
      isPrefixOf(
        contentHistoryQueryRoot(TYPE, ITEM),
        contentRevisionQueryKey(TYPE, ITEM, 7),
      ),
    ).toBe(true);
  });

  it("keeps the timeline and a revision apart", () => {
    expect(contentHistoryListQueryKey(TYPE, ITEM)).not.toEqual(
      contentRevisionQueryKey(TYPE, ITEM, 7),
    );
  });

  it("keeps two revisions of one record apart", () => {
    expect(contentRevisionQueryKey(TYPE, ITEM, 7)).not.toEqual(
      contentRevisionQueryKey(TYPE, ITEM, 8),
    );
  });
});

describe("delivery keys", () => {
  it("keeps one language's addresses apart from another's", () => {
    expect(contentDeliveryLocaleQueryKey(TYPE, ITEM, "en")).not.toEqual(
      contentDeliveryLocaleQueryKey(TYPE, ITEM, "pl"),
    );
  });

  it("stands a content type with no translations on one entry", () => {
    // `undefined` is "this record has exactly one address", and it has to be a
    // stable segment rather than a hole - two calls must agree.
    expect(contentDeliveryLocaleQueryKey(TYPE, ITEM, undefined)).toEqual(
      contentDeliveryLocaleQueryKey(TYPE, ITEM, undefined),
    );
  });

  it("expires every language of one record from the delivery root", () => {
    for (const locale of ["en", "pl", undefined]) {
      expect(
        isPrefixOf(
          contentDeliveryQueryKey(TYPE, ITEM),
          contentDeliveryLocaleQueryKey(TYPE, ITEM, locale),
        ),
      ).toBe(true);
    }
  });
});

describe("a failed read", () => {
  const target = { contentTypeId: TYPE, itemId: ITEM };
  const failure = { error: "Bad gateway" };
  const queryClient = new QueryClient();

  it.each([
    [
      "the timeline",
      async () =>
        await queryClient.infiniteQuery(
          contentRevisionHistoryQueryOptions({
            ...target,
            listRevisions: async () =>
              await Promise.resolve({
                ...failure,
                edges: [],
                pageInfo: { endCursor: null, hasNextPage: false },
              }),
          }),
        ),
    ],
    [
      "one revision",
      async () =>
        await queryClient.query(
          contentRevisionQueryOptions({
            ...target,
            getRevision: async () => await Promise.resolve(failure),
            revisionId: 7,
          }),
        ),
    ],
    [
      "the schedules",
      async () =>
        await queryClient.query(
          contentSchedulesQueryOptions({
            ...target,
            listSchedules: async () =>
              await Promise.resolve({
                ...failure,
                edges: [],
                hasCronAdapter: true,
              }),
          }),
        ),
    ],
    [
      "the delivery state",
      async () =>
        await queryClient.query(
          contentDeliveryQueryOptions({
            ...target,
            readDelivery: async () => await Promise.resolve(failure),
          }),
        ),
    ],
  ])("is an error, not an empty answer: %s", async (_name, read) => {
    await expect(read()).rejects.toThrow("Bad gateway");
  });
});

describe("paging the timeline", () => {
  it("appends pages in the order they were asked for", () => {
    expect(
      flattenContentRevisionPages([
        page([9, 8], { endCursor: 8, hasNextPage: true }),
        page([7, 6], { endCursor: 6, hasNextPage: false }),
      ]).map(edge => edge.id),
    ).toEqual([9, 8, 7, 6]);
  });

  it("keeps the first copy when a restore shifts the boundary row", () => {
    // The cursor is exclusive, so pages should be disjoint - but a restore
    // landing between two requests shifts every row down by one, and a
    // duplicated key is a React warning and a row drawn twice.
    expect(
      flattenContentRevisionPages([
        page([9, 8], { endCursor: 8, hasNextPage: true }),
        page([8, 7], { endCursor: 7, hasNextPage: false }),
      ]).map(edge => edge.id),
    ).toEqual([9, 8, 7]);
  });

  it("is empty for no pages at all", () => {
    expect(flattenContentRevisionPages([])).toEqual([]);
  });

  it("asks for the next page from the cursor the API named", () => {
    expect(
      nextContentRevisionCursor(page([9], { endCursor: 8, hasNextPage: true })),
    ).toBe(8);
  });

  it("stops when the API says there is no next page", () => {
    expect(
      nextContentRevisionCursor(
        page([9], { endCursor: 8, hasNextPage: false }),
      ),
    ).toBeUndefined();
  });

  it("stops on a null cursor rather than restarting from the top", () => {
    // `null` would be a falsy-but-present page param, and the route reads a
    // missing cursor as "start from the newest" - so it would page forever.
    expect(
      nextContentRevisionCursor(
        page([9], { endCursor: null, hasNextPage: true }),
      ),
    ).toBeUndefined();
  });
});

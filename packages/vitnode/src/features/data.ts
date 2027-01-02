import type {
  FeatureTableView,
  FeatureView,
} from "@vitnode/api/features/client";
import type { CartLine } from "@vitnode/api/features/columns";
import type { PublicPerson } from "@vitnode/api/lib/public-people";

import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { FEATURES_PLUGIN_ID } from "@vitnode/api/features/plugin-id";
import { CAPTCHA_TOKEN_HEADER } from "@vitnode/api/lib/fetcher/request-context";
import React from "react";

import { readApiErrorMessage } from "@/lib/read-api-error";
import { rawFetcher } from "@/tanstack/fetcher";

import type { AnyRow, FeatureRelation, FeatureTable } from "./types";

import { siteFeature } from "./admin-name";
import { titleOf } from "./values";

/** Which rows a list shows: `{ status: "open" }`, `{ search: "…" }`, `{ mine: "true" }`. */
export type FeatureFilters = Readonly<Record<string, string>>;

interface FeatureListPage {
  /** Whether the viewer may add a row, if only to some of what it refers to. */
  creates: boolean;
  hasMore: boolean;
  rows: AnyRow[];
  /** Whether the viewer is staff of the feature. */
  staff: boolean;
}

/** A refused request, with the sentence the API answered. */
export class FeatureRequestError extends Error {
  /** The form field it is about. */
  readonly field?: string;
  readonly status: number;

  constructor(message: string, status: number, field?: string) {
    super(message);
    this.field = field;
    this.status = status;
  }
}

const fieldOf = (body: string): string | undefined => {
  try {
    const { field } = JSON.parse(body) as { field?: unknown };

    return typeof field === "string" ? field : undefined;
  } catch {
    return undefined;
  }
};

const assertOk = async (response: Response): Promise<Response> => {
  if (response.ok) return response;
  const field = fieldOf(await response.clone().text());
  throw new FeatureRequestError(
    (await readApiErrorMessage(response)) ?? "",
    response.status,
    field,
  );
};

/** What begins with the key of a feature is refreshed with it. */
export const featureQueryKey = (feature: string): readonly string[] => [
  FEATURES_PLUGIN_ID,
  siteFeature(feature),
  ...(feature === siteFeature(feature) ? [] : ["admin"]),
];

const fetchRows = async (
  feature: string,
  table: string,
  query: FeatureFilters,
): Promise<FeatureListPage> =>
  (await (
    await assertOk(
      await rawFetcher({
        method: "get",
        module: feature,
        path: `/${table}`,
        pluginId: FEATURES_PLUGIN_ID,
        query: { ...query },
      }),
    )
  ).json()) as FeatureListPage;

/** Members whose name has the text in it, for a `member()` column of a table. */
export const findMembers = async (
  feature: string,
  table: string,
  search: string,
): Promise<PublicPerson[]> => {
  if (search.trim() === "") return [];
  const answer = (await (
    await assertOk(
      await rawFetcher({
        method: "get",
        module: feature,
        path: `/${table}/people`,
        pluginId: FEATURES_PLUGIN_ID,
        query: { search: search.trim().slice(0, 64) },
      }),
    )
  ).json()) as { people: PublicPerson[] };

  return answer.people;
};

/** The free times of a table with a `slot()`, by day; read again each time. */
export const freeTimesOptions = (
  feature: string,
  table: string,
  values: FeatureFilters,
) =>
  queryOptions({
    queryFn: async () => {
      const answer = (await (
        await assertOk(
          await rawFetcher({
            method: "get",
            module: feature,
            path: `/${table}/times`,
            pluginId: FEATURES_PLUGIN_ID,
            query: { ...values },
          }),
        )
      ).json()) as { days: Record<string, string[]> };

      return answer.days;
    },
    queryKey: [...featureQueryKey(feature), table, "times", values],
    // Others book meanwhile.
    staleTime: 0,
  });

/** One list of a feature, page by page. */
export const featureListOptions = (
  feature: string,
  table: string,
  filters: FeatureFilters = {},
) =>
  infiniteQueryOptions({
    getNextPageParam: (last: FeatureListPage, pages) =>
      last.hasMore
        ? pages.reduce((total, { rows }) => total + rows.length, 0)
        : null,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<FeatureListPage> =>
      await fetchRows(feature, table, {
        ...filters,
        ...(pageParam > 0 ? { offset: String(pageParam) } : {}),
      }),
    queryKey: [...featureQueryKey(feature), table, filters],
  });

/**
 * A few rows of a feature for a page outside it, with what it takes to draw
 * them. `null` when `load` finds nothing to show. Refreshed with the feature.
 */
export const featureHighlightsOptions = (
  feature: string,
  load: () => Promise<
    undefined | { filters: FeatureFilters; table: string; view: FeatureView }
  >,
) =>
  queryOptions({
    queryFn: async () => {
      const found = await load();
      if (!found) return null;
      const { rows } = await fetchRows(feature, found.table, found.filters);

      return { rows, table: found.table, view: found.view };
    },
    queryKey: [...featureQueryKey(feature), "highlights"],
  });

/**
 * Which part of a table a page lists: its own rows, or on the feature's main
 * page what no other page shows.
 */
export const pageFilterOf = (
  { pages }: Pick<FeatureView, "pages">,
  table: string,
  page?: string,
): FeatureFilters => {
  const ofTable = pages.filter(other => other.table === table);
  if (ofTable.length === 0) return {};

  return {
    page: ofTable.some(({ name }) => name === page) ? (page ?? "") : "main",
  };
};

/** What of a link's filters a table still has, so an old link opens the list. */
export const knownFilters = (
  { columns, sorts }: FeatureTableView,
  filters: FeatureFilters,
): FeatureFilters =>
  Object.fromEntries(
    Object.entries(filters).filter(([key, value]) =>
      key === "sort"
        ? sorts.includes(value)
        : key in columns || ["id", "mine", "search"].includes(key),
    ),
  );

/** The filters of one table in the URL, as `?orders.status=new`. */
export const filtersInSearch = (
  search: unknown,
  table: string,
): FeatureFilters =>
  Object.fromEntries(
    Object.entries((search ?? {}) as Record<string, unknown>)
      .flatMap(([key, value]) =>
        key.startsWith(`${table}.`) &&
        (typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean")
          ? [[key.slice(table.length + 1), String(value)] as const]
          : [],
      )
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

/** A table's filters, kept in the URL so a filtered list can be shared. */
export const useFeatureFilters = (
  table: string,
): [FeatureFilters, (key: string, value: null | string) => void] => {
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const filters = filtersInSearch(search, table);

  return [
    filters,
    (key, value) => {
      void navigate({
        replace: true,
        resetScroll: false,
        search: {
          ...search,
          [`${table}.${key}`]: value ?? undefined,
        } as never,
        to: ".",
      });
    },
  ];
};

interface WireRelation extends Omit<FeatureRelation, "feature" | "name"> {
  items: AnyRow[];
}

const isRelation = (value: unknown): value is WireRelation =>
  typeof value === "object" && value !== null && "items" in value;

/** Whether a new row under `parent` waits for an answer that others don't. */
const asksFirst = (
  { columns }: FeatureTableView,
  key: string,
  parent: AnyRow,
): boolean => {
  const when = Object.values(columns).find(({ decision }) => decision)?.decision
    ?.when;

  return (
    typeof when === "object" &&
    Object.entries(when).every(
      ([reference, values]) =>
        reference === key &&
        Object.entries(values).every(
          ([name, value]) =>
            (parent as unknown as Record<string, unknown>)[name] === value,
        ),
    )
  );
};

/** Tells each row's relations which table and parent they belong to. */
export const withHandles = <Row extends AnyRow>(
  view: FeatureView,
  table: string,
  row: Row,
): Row => {
  const relations = Object.entries(row).filter(
    (entry): entry is [string, WireRelation] => isRelation(entry[1]),
  );
  const values = Object.fromEntries(
    Object.entries(row).filter(([, value]) => !isRelation(value)),
  ) as Row;

  return {
    ...values,
    ...Object.fromEntries(
      relations.map(([name, relation]) => {
        const key =
          Object.entries(view.tables[name].columns).find(
            ([, column]) => column.table === table,
          )?.[0] ?? "";

        return [
          name,
          {
            ...relation,
            asks: asksFirst(view.tables[name], key, row),
            feature: view.name,
            // The server leaves out the parent they all share.
            items: relation.items.map(item =>
              withHandles(view, name, { ...item, [key]: values }),
            ),
            name,
            parent: { id: row.id, key, title: titleOf(view, table, row) },
          },
        ];
      }),
    ),
  };
};

/** The rows of a table, for a page that draws them itself. */
export const useFeatureRows = <Row extends AnyRow>(
  view: FeatureView,
  table: FeatureTable<Row>,
  filters: FeatureFilters = {},
) => {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(
      featureListOptions(table.feature, table.name, filters),
    );
  const rows = React.useMemo(() => {
    // A row added meanwhile moves the others down, onto the next page.
    const byId = new Map(
      data.pages.flatMap(page =>
        page.rows.map(row => [row.id, withHandles(view, table.name, row)]),
      ),
    );

    return [...byId.values()] as unknown as Row[];
  }, [data, table.name, view]);

  return {
    creates: data.pages[0].creates,
    hasMore: hasNextPage,
    isLoadingMore: isFetchingNextPage,
    loadMore: async () => {
      await fetchNextPage();
    },
    rows,
    staff: data.pages[0].staff,
  };
};

/** What `POST /{table}/preview` answers, see the API's `previewFeatureRow`. */
interface Preview {
  lines: CartLine[];
  problems: Record<string, string>;
  values: Record<string, unknown>;
}

/** How long a form has to be still before the server is asked what it costs. */
const PREVIEW_DELAY = 400;

/**
 * What the server would work out for a row that is not added yet, such as a
 * total. `null` asks nothing. The last answer stays until the next one.
 */
export const usePreview = (
  table: FeatureTable,
  input: null | Record<string, unknown>,
) => {
  const key = JSON.stringify(input);
  const [settled, setSettled] = React.useState(key);
  React.useEffect(() => {
    const timer = setTimeout(() => setSettled(key), PREVIEW_DELAY);

    return () => clearTimeout(timer);
  }, [key]);

  return useQuery({
    enabled: settled !== "null",
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (await (
        await assertOk(
          await rawFetcher({
            body: JSON.parse(settled) as Record<string, unknown>,
            method: "post",
            module: table.feature,
            path: `/${table.name}/preview`,
            pluginId: FEATURES_PLUGIN_ID,
          }),
        )
      ).json()) as Preview,
    queryKey: [
      ...featureQueryKey(table.feature),
      table.name,
      "preview",
      settled,
    ],
    retry: false,
  });
};

/** One change, and a refresh of what the feature shows. */
export const useFeatureRequest = (feature: string) => {
  const queryClient = useQueryClient();

  return React.useCallback(
    async (
      method: "delete" | "patch" | "post",
      path: string,
      body?: Record<string, unknown>,
      /** A guest's proof, on a site with a captcha. */
      captchaToken = "",
    ) => {
      try {
        await assertOk(
          await rawFetcher({
            ...(body === undefined ? {} : { body }),
            ...(captchaToken === ""
              ? {}
              : {
                  additionalHeaders: { [CAPTCHA_TOKEN_HEADER]: captchaToken },
                }),
            method,
            module: feature,
            path,
            pluginId: FEATURES_PLUGIN_ID,
          }),
        );
      } finally {
        // After a refusal too: the page showed something that has changed.
        await queryClient.invalidateQueries({
          queryKey: featureQueryKey(siteFeature(feature)),
        });
      }
    },
    [feature, queryClient],
  );
};

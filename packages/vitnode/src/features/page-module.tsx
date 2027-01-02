import type { FeatureView } from "@vitnode/api/features/client";

import { notFound } from "@tanstack/react-router";

import type { PluginRouteHead, PluginRoutePageProps } from "@/routing";

import { defineRoute } from "@/tanstack/plugin-routes";

import type { FeatureSite } from "./context";
import type { AnyRow } from "./types";

import { FeatureSiteContext } from "./context";
import {
  featureListOptions,
  FeatureRequestError,
  filtersInSearch,
  knownFilters,
  pageFilterOf,
} from "./data";
import { BuiltInPage, BuiltInSubPage } from "./page";
import { isPictureUrl } from "./picture";
import { RowPage } from "./row-page";
import { fieldOf, headingOf, imageColumnOf } from "./values";

const MAX_DESCRIPTION = 160;
/** The largest id Postgres has; the API refuses what is no id at all. */
const MAX_ID = 2_147_483_647;

/** The route module of a feature's page: its title, and the rows it opens with. */
export const featurePageModule = ({
  Page,
  reads,
  ...site
}: FeatureSite & {
  Page?: React.ComponentType;
  /** The tables the main page lists; another page has one. */
  reads: readonly string[];
}) => {
  const { page, view } = site;
  const sub = view.pages.find(({ name }) => name === page);
  const Shown = Page ?? (sub ? BuiltInSubPage : BuiltInPage);
  const FeatureRoute = () => (
    <FeatureSiteContext value={site}>
      <Shown />
    </FeatureSiteContext>
  );

  return {
    default: FeatureRoute,
    route: defineRoute<Record<string, never>, Record<string, unknown>>({
      head: () => ({
        description: sub ? sub.description : view.description,
        title: sub ? sub.title : view.title,
      }),
      load: async ({ context, search }) => {
        await Promise.all(
          (sub ? [sub.table] : reads).map(async table =>
            context.queryClient
              .infiniteQuery(
                featureListOptions(view.name, table, {
                  ...pageFilterOf(view, table, page),
                  ...knownFilters(
                    view.tables[table],
                    filtersInSearch(search, table),
                  ),
                }),
              )
              // The page asks again, and shows the error if that fails too.
              .catch(() => undefined),
          ),
        );

        return {};
      },
      parseSearch: input => (input ?? {}) as Record<string, unknown>,
    }),
  };
};

/** What a row's page says about itself in a search result or a shared link. */
export const rowHeadOf = (
  view: FeatureView,
  table: string,
  row: AnyRow,
): PluginRouteHead => {
  const { columns } = view.tables[table];
  const title = headingOf(view, table, row);
  const text = Object.keys(columns)
    .filter(key => columns[key].multiline)
    .map(key => String(fieldOf(row, key) ?? "").trim())
    .find(value => value !== "")
    ?.replaceAll(/\s+/g, " ");
  const image = imageColumnOf(view.tables[table]);
  const url = image === undefined ? null : fieldOf(row, image);

  return {
    description:
      text !== undefined && text.length > MAX_DESCRIPTION
        ? `${text.slice(0, MAX_DESCRIPTION - 1).trimEnd()}…`
        : (text ?? view.description),
    title,
    ...(typeof url === "string" && isPictureUrl(url)
      ? { openGraph: { image: { alt: title, url }, type: "article" } }
      : {}),
  };
};

/** The route module of the page each row of `table` has. */
export const featureRowModule = ({
  table,
  ...site
}: FeatureSite & { table: string }) => {
  const { view } = site;
  const RowRoute = ({ params }: PluginRoutePageProps<PluginRouteHead>) => (
    <FeatureSiteContext value={site}>
      <RowPage id={params.id} key={params.id} table={table} />
    </FeatureSiteContext>
  );

  return {
    default: RowRoute,
    route: defineRoute<PluginRouteHead>({
      head: ({ loaderData }) => loaderData ?? {},
      load: async ({ context, params: { id } }) => {
        const isId = /^[1-9]\d*$/.test(id) && Number(id) <= MAX_ID;
        const row = isId
          ? await context.queryClient
              .infiniteQuery(featureListOptions(view.name, table, { id }))
              .then(({ pages }) => pages[0]?.rows[0])
              .catch((error: unknown) => {
                // Not for this visitor: the same as not there.
                if (
                  error instanceof FeatureRequestError &&
                  error.status < 500
                ) {
                  return undefined;
                }
                throw error;
              })
          : undefined;
        if (row === undefined) {
          // oxlint-disable-next-line typescript/only-throw-error
          throw notFound();
        }

        return rowHeadOf(view, table, row);
      },
    }),
  };
};

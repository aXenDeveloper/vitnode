import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import type { PluginRoutePageProps } from "@/routing";

import { defineRoute } from "@/tanstack/plugin-routes";

import type {
  LegalChangesRouteData,
  LegalRouteData,
  LegalVersionRouteData,
} from "./route";
import type { LegalChangesSearch } from "./route-search";

import {
  loadLegalChangesRoute,
  loadLegalDocumentRoute,
  loadLegalHistoryRoute,
  loadLegalVersionRoute,
} from "./route";
import {
  LegalChangesScreen,
  LegalDocumentScreen,
  LegalHistoryScreen,
  LegalVersionScreen,
} from "./screens";

/*
 * One factory per page shape, so `/terms/...` and `/privacy/...` stay two
 * thin page modules each instead of a `/:kind` segment that would shadow
 * every other top-level path.
 */

export const LegalDocumentPage = ({
  loaderData,
}: PluginRoutePageProps<LegalRouteData>) => (
  <LegalDocumentScreen kind={loaderData.kind} />
);

export const legalDocumentRoute = (kind: LegalDocumentKind) =>
  defineRoute<LegalRouteData>({
    load: async ({ context, t }) =>
      await loadLegalDocumentRoute(kind, { context, t }),
    head: ({ loaderData }) => ({
      description: loaderData?.description,
      robots: "index, follow",
      title: loaderData?.title,
    }),
  });

export const LegalHistoryPage = ({
  loaderData,
}: PluginRoutePageProps<LegalRouteData>) => (
  <LegalHistoryScreen kind={loaderData.kind} />
);

export const legalHistoryRoute = (kind: LegalDocumentKind) =>
  defineRoute<LegalRouteData>({
    load: async ({ context, t }) =>
      await loadLegalHistoryRoute(kind, { context, t }),
    head: ({ loaderData }) => ({ title: loaderData?.title }),
  });

export const LegalVersionPage = ({
  loaderData,
}: PluginRoutePageProps<LegalVersionRouteData>) => (
  <LegalVersionScreen kind={loaderData.kind} version={loaderData.version} />
);

export const legalVersionRoute = (kind: LegalDocumentKind) =>
  defineRoute<LegalVersionRouteData>({
    load: async ({ context, params, t }) =>
      await loadLegalVersionRoute(kind, params.version, { context, t }),
    head: ({ loaderData }) => ({
      description: loaderData?.description,
      title: loaderData?.title,
    }),
  });

export const LegalChangesPage = ({
  loaderData,
}: PluginRoutePageProps<LegalChangesRouteData, LegalChangesSearch>) => (
  <LegalChangesScreen
    from={loaderData.from}
    kind={loaderData.kind}
    version={loaderData.version}
  />
);

export const legalChangesRoute = (kind: LegalDocumentKind) =>
  defineRoute<LegalChangesRouteData, LegalChangesSearch>({
    load: async ({ context, params, search, t }) =>
      await loadLegalChangesRoute(kind, params.version, search, { context, t }),
    head: ({ loaderData }) => ({
      robots: "noindex, follow",
      title: loaderData?.title,
    }),
  });

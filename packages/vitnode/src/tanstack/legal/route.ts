import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { notFound } from "@tanstack/react-router";

import type { PluginRouteTranslator } from "@/routing";
import type { RouteLoadContext } from "@/tanstack/plugin-routes";

import {
  legalChangesQueryOptions,
  legalCurrentQueryOptions,
  legalHistoryQueryOptions,
  LegalRequestError,
  legalVersionQueryOptions,
} from "@/views/legal/legal-query";

import type { LegalChangesSearch } from "./route-search";

/** What every legal page's loader hands its screen and `head`. */
export interface LegalRouteData {
  description: string;
  kind: LegalDocumentKind;
  title: string;
}

export interface LegalVersionRouteData extends LegalRouteData {
  version: number;
}

export interface LegalChangesRouteData extends LegalVersionRouteData {
  from: null | number;
}

interface LoadArgs {
  context: RouteLoadContext;
  t: PluginRouteTranslator;
}

/** A `:version` segment as a version number, or a `404`. */
export const parseLegalVersionParam = (value: string | undefined): number => {
  const version = Number(value);
  if (!Number.isInteger(version) || version < 1) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  return version;
};

const rethrowNotFound = (error: unknown): never => {
  if (error instanceof LegalRequestError && error.status === 404) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  throw error;
};

const kindTitle = (kind: LegalDocumentKind, t: PluginRouteTranslator) =>
  t(`core.legal.kind.${kind}`);

/**
 * `/terms` or `/privacy`. Not cached for long: the current version changes at
 * an announced moment, so the query keeps the API's short freshness instead
 * of `staleTime: "static"`. A `404` until something has been announced.
 */
export const loadLegalDocumentRoute = async (
  kind: LegalDocumentKind,
  { context, t }: LoadArgs,
): Promise<LegalRouteData> => {
  const [current] = await Promise.all([
    context.queryClient.query(legalCurrentQueryOptions(kind, context.locale)),
    context.queryClient.query(legalHistoryQueryOptions(kind, context.locale)),
  ]);
  if (!current.effective && !current.upcoming) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  return {
    description: current.effective?.summary.slice(0, 160) ?? "",
    kind,
    title: current.effective?.title ?? kindTitle(kind, t),
  };
};

/**
 * The effective or upcoming version by number (archived ones are a `404`).
 * Kept on the query's short freshness, not `staleTime: "static"`: staff can
 * replace an upcoming version in place under the same number, and its
 * activation status changes at the announced moment.
 */
export const loadLegalVersionRoute = async (
  kind: LegalDocumentKind,
  versionParam: string | undefined,
  { context, t }: LoadArgs,
): Promise<LegalVersionRouteData> => {
  const version = parseLegalVersionParam(versionParam);
  const [detail] = await Promise.all([
    context.queryClient
      .query(legalVersionQueryOptions(kind, version, context.locale))
      .catch(rethrowNotFound),
    context.queryClient.query(legalHistoryQueryOptions(kind, context.locale)),
  ]);

  return {
    description: detail.summary.slice(0, 160),
    kind,
    title: `${detail.title} - ${t("core.legal.version", { version })}`,
    version,
  };
};

/** The comparison page. Short freshness for the same reason as the version page. */
export const loadLegalChangesRoute = async (
  kind: LegalDocumentKind,
  versionParam: string | undefined,
  search: LegalChangesSearch,
  { context, t }: LoadArgs,
): Promise<LegalChangesRouteData> => {
  const version = parseLegalVersionParam(versionParam);
  const from = search.from ?? null;
  const comparison = await context.queryClient
    .query(legalChangesQueryOptions(kind, version, search.from, context.locale))
    .catch(rethrowNotFound);

  return {
    description: "",
    from,
    kind,
    title: t("core.legal.changes.title", {
      document: comparison.after.title,
      version,
    }),
    version,
  };
};

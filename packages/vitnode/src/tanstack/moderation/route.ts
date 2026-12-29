import type { QueryClient } from "@tanstack/react-query";

import { notFound } from "@tanstack/react-router";

import type { PluginRouteTranslator } from "@/routing";
import type { BoardPerson } from "@/views/moderation/modcp/board/board-moves";

import { announcementAccessQueryOptions } from "@/views/moderation/announcements/announcements-api";
import {
  MODCP_BOARD_STATUSES,
  modcpApprovalFiltersQueryOptions,
  modcpApprovalQueryOptions,
  modcpApprovalsQueryOptions,
  modcpAssigneesQueryOptions,
  modcpBoardColumnQueryOptions,
  modcpNavCountsQueryOptions,
  modcpReportQueryOptions,
  ModcpRequestError,
} from "@/views/moderation/modcp/modcp-query";
import { reportReasonsQueryOptions } from "@/views/moderation/report-reasons-query";

import type { AuthenticatedState } from "../auth/state";
import type { ModcpApprovalsRouteSearch } from "./approvals-route-search";
import type { ModcpReportsRouteSearch } from "./route-search";

import { modcpApprovalsFilter } from "./approvals-route-search";
import { modcpBoardFilter } from "./route-search";

export interface ModcpRouteData {
  description: string;
  title: string;
}

export interface ModcpReportsRouteData extends ModcpRouteData {
  me: BoardPerson;
}

export const requireModeratorRoute = (auth: AuthenticatedState): void => {
  if (!auth.user.isModerator) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }
};

/** A serial id from the URL, or the route's 404. */
const routeIdOf = (raw: string): number => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(id) || id > 2_147_483_647) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  return id;
};

/** Turns the API's 404 - which also covers "not in your scope" - into the route's. */
const withNotFound = async (load: () => Promise<unknown>): Promise<void> => {
  try {
    await load();
  } catch (error) {
    if (error instanceof ModcpRequestError && error.status === 404) {
      // oxlint-disable-next-line typescript/only-throw-error
      throw notFound();
    }
    throw error;
  }
};

/**
 * Reason chips render empty until the reasons resolve, so warming them with
 * the page keeps every chip (and what follows it) from widening after
 * hydration. A failure is left to the chips' own query.
 */
const warmReportReasons = async (queryClient: QueryClient): Promise<void> => {
  await queryClient.query(reportReasonsQueryOptions()).catch(() => undefined);
};

/**
 * The nav's open/pending counts and whether it lists Announcements, warmed
 * with every ModCP page so the phone chips don't widen (and push their
 * neighbours) once they land.
 */
export const warmModcpNavCounts = async (
  queryClient: QueryClient,
): Promise<void> => {
  const { approvals, reports } = modcpNavCountsQueryOptions();
  await Promise.all([
    queryClient.query(approvals).catch(() => undefined),
    queryClient.query(reports).catch(() => undefined),
    // Whether Announcements is in the nav: a 403 leaves it out.
    queryClient.query(announcementAccessQueryOptions()).catch(() => undefined),
  ]);
};

export const loadModcpReportsRoute = async ({
  auth,
  queryClient,
  search,
  t,
}: {
  auth: AuthenticatedState;
  queryClient: QueryClient;
  search: ModcpReportsRouteSearch;
  t: PluginRouteTranslator;
}): Promise<ModcpReportsRouteData> => {
  requireModeratorRoute(auth);
  const filter = modcpBoardFilter(search);
  await Promise.all([
    ...MODCP_BOARD_STATUSES.map(
      async status =>
        await queryClient.infiniteQuery({
          ...modcpBoardColumnQueryOptions(status, filter),
          staleTime: "static",
        }),
    ),
    warmReportReasons(queryClient),
    warmModcpNavCounts(queryClient),
  ]);

  const { user } = auth;

  return {
    description: t("core.moderation.modcp.reports.desc"),
    me: {
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl,
      id: user.id,
      name: user.name,
      nameCode: user.nameCode,
      role: { color: null, prefix: null },
    },
    title: t("core.moderation.modcp.reports.title"),
  };
};

export interface ModcpReportRouteData extends ModcpRouteData {
  id: number;
  userId: number;
}

export const loadModcpReportRoute = async ({
  auth,
  id: raw,
  queryClient,
  t,
}: {
  auth: AuthenticatedState;
  id: string;
  queryClient: QueryClient;
  t: PluginRouteTranslator;
}): Promise<ModcpReportRouteData> => {
  requireModeratorRoute(auth);
  const id = routeIdOf(raw);

  await Promise.all([
    withNotFound(async () => {
      const detail = await queryClient.query({
        ...modcpReportQueryOptions(id),
        staleTime: "static",
      });
      // Warmed with the report so "Assign to me" is there on first paint
      // instead of pushing the details rows down once it resolves. The
      // sidebar asks for them only when the moderator can reassign, and says
      // so itself when they fail to load.
      if (detail.permissions.manage && detail.report.status !== "done") {
        await queryClient
          .query(modcpAssigneesQueryOptions(id))
          .catch(() => undefined);
      }
    }),
    warmReportReasons(queryClient),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.modcp.reports.desc"),
    id,
    title: t("core.moderation.modcp.detail.title", { id }),
    userId: auth.user.id,
  };
};

export const loadModcpApprovalsRoute = async ({
  auth,
  queryClient,
  search,
  t,
}: {
  auth: AuthenticatedState;
  queryClient: QueryClient;
  search: ModcpApprovalsRouteSearch;
  t: PluginRouteTranslator;
}): Promise<ModcpRouteData> => {
  requireModeratorRoute(auth);
  await Promise.all([
    queryClient.query({
      ...modcpApprovalsQueryOptions(modcpApprovalsFilter(search)),
      staleTime: "static",
    }),
    queryClient.query({
      ...modcpApprovalFiltersQueryOptions(),
      staleTime: "static",
    }),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.modcp.approvals.desc"),
    title: t("core.moderation.modcp.approvals.title"),
  };
};

export interface ModcpApprovalRouteData extends ModcpRouteData {
  id: number;
}

export const loadModcpApprovalRoute = async ({
  auth,
  id: raw,
  queryClient,
  t,
}: {
  auth: AuthenticatedState;
  id: string;
  queryClient: QueryClient;
  t: PluginRouteTranslator;
}): Promise<ModcpApprovalRouteData> => {
  requireModeratorRoute(auth);
  const id = routeIdOf(raw);

  await Promise.all([
    withNotFound(
      async () =>
        await queryClient.query({
          ...modcpApprovalQueryOptions(id),
          staleTime: "static",
        }),
    ),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.modcp.approvals.desc"),
    id,
    title: t("core.moderation.modcp.approvals.detail.title", { id }),
  };
};

import type { QueryClient } from "@tanstack/react-query";

import { notFound } from "@tanstack/react-router";

import type { PluginRouteTranslator } from "@/routing";

import {
  announcementAccessQueryOptions,
  announcementQueryOptions,
  announcementsListQueryOptions,
} from "@/views/moderation/announcements/announcements-api";
import { ModcpRequestError } from "@/views/moderation/modcp/modcp-query";

import type { AuthenticatedState } from "../auth/state";
import type { ModcpAnnouncementsRouteSearch } from "./announcements-route-search";
import type { ModcpRouteData } from "./route";

import {
  modcpAnnouncementsFilter,
} from "./announcements-route-search";
import { requireModeratorRoute, warmModcpNavCounts } from "./route";

export * from "./announcements-route-search";

/** The page is the route's 404 for a moderator without any announcement grant. */
const requireAnnouncementAccess = async (queryClient: QueryClient) => {
  try {
    await queryClient.query({
      ...announcementAccessQueryOptions(),
      staleTime: "static",
    });
  } catch (error) {
    if (
      error instanceof ModcpRequestError &&
      (error.status === 403 || error.status === 404)
    ) {
      // oxlint-disable-next-line typescript/only-throw-error
      throw notFound();
    }
    throw error;
  }
};

export const loadModcpAnnouncementsRoute = async ({
  auth,
  queryClient,
  search,
  t,
}: {
  auth: AuthenticatedState;
  queryClient: QueryClient;
  search: ModcpAnnouncementsRouteSearch;
  t: PluginRouteTranslator;
}): Promise<ModcpRouteData> => {
  requireModeratorRoute(auth);
  await requireAnnouncementAccess(queryClient);
  await Promise.all([
    queryClient.query({
      ...announcementsListQueryOptions(modcpAnnouncementsFilter(search)),
      staleTime: "static",
    }),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.announcements.desc"),
    title: t("core.moderation.announcements.title"),
  };
};

export interface ModcpAnnouncementEditorRouteData extends ModcpRouteData {
  id: null | number;
}

export const loadModcpAnnouncementEditorRoute = async ({
  auth,
  id: raw,
  queryClient,
  t,
}: {
  auth: AuthenticatedState;
  id: null | string;
  queryClient: QueryClient;
  t: PluginRouteTranslator;
}): Promise<ModcpAnnouncementEditorRouteData> => {
  requireModeratorRoute(auth);
  await requireAnnouncementAccess(queryClient);
  const id =
    raw === null ? null : /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : Number.NaN;
  if (id !== null && (!Number.isSafeInteger(id) || id > 2_147_483_647)) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  await Promise.all([
    id === null
      ? undefined
      : queryClient
          .query({ ...announcementQueryOptions(id), staleTime: "static" })
          .catch((error: unknown) => {
            if (error instanceof ModcpRequestError && error.status === 404) {
              // oxlint-disable-next-line typescript/only-throw-error
              throw notFound();
            }
            throw error;
          }),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.announcements.editor.desc"),
    id,
    title:
      id === null
        ? t("core.moderation.announcements.editor.create_title")
        : t("core.moderation.announcements.editor.edit_title"),
  };
};

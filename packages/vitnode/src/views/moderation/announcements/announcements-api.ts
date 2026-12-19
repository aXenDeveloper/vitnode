import type { AnnouncementInput } from "@vitnode/api/lib/announcements/const";

import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "@/tanstack/fetcher";

import { ModcpRequestError } from "../modcp/modcp-query";

export const ANNOUNCEMENTS_MODCP_ROOT = [
  "vitnode",
  "moderation",
  "announcements",
] as const;

const fetchAccess = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "moderation",
    path: "/announcements/access",
  });
  if (!response.ok) {
    throw new ModcpRequestError(response.status, "announcement permissions");
  }

  return await response.json();
};

export type ModcpAnnouncementAccess = Awaited<ReturnType<typeof fetchAccess>>;

/** What the moderator may do with announcements; a `403` means nothing at all. */
export const announcementAccessQueryOptions = () =>
  queryOptions({
    queryFn: fetchAccess,
    queryKey: [...ANNOUNCEMENTS_MODCP_ROOT, "access"],
    retry: false,
    staleTime: 60_000,
  });

export interface ModcpAnnouncementsFilter {
  authorId?: number;
  page: number;
  pageSize: number;
  scope?: string;
  search?: string;
  status:
    | "all"
    | "archived"
    | "draft"
    | "expired"
    | "live"
    | "paused"
    | "scheduled";
}

const fetchAnnouncements = async (filter: ModcpAnnouncementsFilter) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: filter },
    method: "get",
    module: "moderation",
    path: "/announcements",
  });
  if (!response.ok) {
    throw new ModcpRequestError(response.status, "announcements");
  }

  return await response.json();
};

export type ModcpAnnouncementsPage = Awaited<
  ReturnType<typeof fetchAnnouncements>
>;

export type ModcpAnnouncement = ModcpAnnouncementsPage["items"][number];

export const announcementsListQueryOptions = (
  filter: ModcpAnnouncementsFilter,
) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchAnnouncements(filter),
    queryKey: [...ANNOUNCEMENTS_MODCP_ROOT, "list", filter],
    retry: false,
    staleTime: 10_000,
  });

const fetchAnnouncement = async (id: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id } },
    method: "get",
    module: "moderation",
    path: "/announcements/{id}",
  });
  if (!response.ok) {
    throw new ModcpRequestError(response.status, "the announcement");
  }

  return await response.json();
};

export const announcementQueryOptions = (id: number) =>
  queryOptions({
    queryFn: async () => await fetchAnnouncement(id),
    queryKey: [...ANNOUNCEMENTS_MODCP_ROOT, "detail", id],
    retry: false,
    staleTime: 0,
  });

const fetchPlacementResources = async (family: string, search: string) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: {
      params: { family },
      query: search ? { search } : {},
    },
    method: "get",
    module: "moderation",
    path: "/announcements/placements/{family}",
  });
  if (!response.ok) {
    throw new ModcpRequestError(response.status, "placement resources");
  }

  return (await response.json()).items;
};

export type ModcpPlacementResource = Awaited<
  ReturnType<typeof fetchPlacementResources>
>[number];

export const placementResourcesQueryOptions = (
  family: string,
  search: string,
) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchPlacementResources(family, search),
    queryKey: [...ANNOUNCEMENTS_MODCP_ROOT, "placements", family, search],
    retry: false,
    staleTime: 30_000,
  });

export const searchAnnouncementRoles = async (search: string) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: search ? { search } : {} },
    method: "get",
    module: "moderation",
    path: "/announcements/roles",
  });
  if (!response.ok) throw new ModcpRequestError(response.status, "roles");

  return (await response.json()).items;
};

export const announcementRolesQueryOptions = (ids: readonly number[]) =>
  queryOptions({
    enabled: ids.length > 0,
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: { ids: ids.join(",") } },
        method: "get",
        module: "moderation",
        path: "/announcements/roles",
      });
      if (!response.ok) throw new ModcpRequestError(response.status, "roles");

      return (await response.json()).items;
    },
    queryKey: [
      ...ANNOUNCEMENTS_MODCP_ROOT,
      "roles",
      [...ids].sort((a, b) => a - b),
    ],
    retry: false,
    staleTime: 60_000,
  });

/** A write's answer: the saved announcement, or the API's error code. */
export type AnnouncementWriteResult =
  | {
      error: {
        code: string;
        currentVersion?: number;
        denied?: {
          family: string;
          includeDescendants: boolean;
          resourceId: string;
        }[];
        status: number;
      };
    }
  | { ok: ModcpAnnouncement };

const readWrite = async (
  response: Response,
): Promise<AnnouncementWriteResult> => {
  const body: unknown = await response.json().catch(() => ({}));
  if (response.ok) return { ok: body as ModcpAnnouncement };
  const error = (body ?? {}) as {
    currentVersion?: number;
    denied?: {
      family: string;
      includeDescendants: boolean;
      resourceId: string;
    }[];
    error?: string;
  };

  return {
    error: {
      code: error.error ?? "unknown",
      currentVersion: error.currentVersion,
      denied: error.denied,
      status: response.status,
    },
  };
};

export const createAnnouncementRequest = async (body: {
  announcement: AnnouncementInput;
  intent: "draft" | "publish";
  requestKey: null | string;
}): Promise<AnnouncementWriteResult> =>
  await readWrite(
    await fetcher({
      plugin: manifest.id,
      args: { body },
      method: "post",
      module: "moderation",
      path: "/announcements",
    }),
  );

export const updateAnnouncementRequest = async (
  id: number,
  body: {
    announcement: AnnouncementInput;
    intent: "draft" | "publish";
    version: number;
  },
): Promise<AnnouncementWriteResult> =>
  await readWrite(
    await fetcher({
      plugin: manifest.id,
      args: { body, params: { id } },
      method: "put",
      module: "moderation",
      path: "/announcements/{id}",
    }),
  );

export const changeAnnouncementStatusRequest = async (
  id: number,
  body: {
    action: "archive" | "pause" | "publish" | "resume";
    endsAt?: null | string;
    version: number;
  },
): Promise<AnnouncementWriteResult> =>
  await readWrite(
    await fetcher({
      plugin: manifest.id,
      args: { body, params: { id } },
      method: "post",
      module: "moderation",
      path: "/announcements/{id}/status",
    }),
  );

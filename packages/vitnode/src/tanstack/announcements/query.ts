import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "../fetcher";

/** Where a page asks notices for: the whole site, or one registered resource. */
export interface AnnouncementQueryContext {
  /** The placement family, e.g. `forum.forums`; `null` for the site. */
  family: null | string;
  resourceId: null | string;
}

export const SITE_ANNOUNCEMENT_CONTEXT: AnnouncementQueryContext = {
  family: null,
  resourceId: null,
};

export const announcementsQueryKey = [
  "@vitnode/core",
  "announcements",
] as const;

const fetchActiveAnnouncements = async (
  context: AnnouncementQueryContext,
  locale: string,
) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: {
      query: {
        locale,
        ...(context.family && context.resourceId
          ? { family: context.family, resourceId: context.resourceId }
          : {}),
      },
    },
    method: "get",
    module: "announcements",
    path: "/active",
  });
  if (!response.ok) {
    throw new Error(`Announcements did not load (${response.status}).`);
  }

  return await response.json();
};

export type ActiveAnnouncements = Awaited<
  ReturnType<typeof fetchActiveAnnouncements>
>;

export type ActiveAnnouncement = ActiveAnnouncements["items"][number];

/**
 * The notices a viewer gets on a page, best first, as a TanStack Query. Each
 * viewer has their own entry - a guest's answer is shareable, a member's is
 * private - and a page re-asks when it becomes visible again. Universal.
 *
 * @example
 * ```ts
 * import { announcementsQueryOptions } from "@vitnode/core/tanstack/announcements";
 *
 * const { items } = await queryClient.query(
 *   announcementsQueryOptions({
 *     context: { family: "forum.forums", resourceId: "12" },
 *     locale: "en",
 *     viewerId: null,
 *   }),
 * );
 * ```
 */
export const announcementsQueryOptions = ({
  context,
  locale,
  viewerId,
}: {
  context: AnnouncementQueryContext;
  locale: string;
  /** The signed-in user's id, or `null` for a guest. */
  viewerId: null | number;
}) =>
  queryOptions({
    queryFn: async () => await fetchActiveAnnouncements(context, locale),
    queryKey: [
      ...announcementsQueryKey,
      "active",
      locale,
      context.family ?? "site",
      context.resourceId ?? "",
      viewerId ?? "guest",
    ] as const,
    refetchOnWindowFocus: true,
    retry: false,
    staleTime: 30_000,
  });

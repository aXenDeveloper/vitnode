import type { MultiLangValue } from "@vitnode/api/lib/helpers/multi-lang";
import type { ProfileFieldDisplay } from "@vitnode/api/lib/profile-fields/projection";

import { queryOptions } from "@tanstack/react-query";
import { resolveLangValue } from "@vitnode/api/lib/helpers/multi-lang";
import { manifest } from "@vitnode/api/manifest";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { getIntlRuntime } from "@/tanstack/i18n/runtime";

/** A label or choice name in `locale`, falling back to the site default. */
export const resolveProfileFieldText = (
  value: MultiLangValue,
  locale: string,
): string =>
  resolveLangValue(value, {
    defaultLanguage: getIntlRuntime().defaultLocale,
    locale,
  });

export const PROFILE_FIELDS_QUERY_ROOT = ["vitnode", "profile-fields"] as const;

/** Cache key of a member's public answers: the same for every viewer. */
export const publicProfileFieldsQueryKey = (userId: number) =>
  [...PROFILE_FIELDS_QUERY_ROOT, userId, "public"] as const;

/** Cache key of what one signed-in viewer may see beyond the public answers. */
export const viewerProfileFieldsQueryKey = (userId: number, viewerId: number) =>
  [...PROFILE_FIELDS_QUERY_ROOT, userId, "viewer", viewerId] as const;

/** The signed-in member's own custom fields form. */
export const myProfileFieldsQueryKey = () =>
  ["vitnode", "users", "me", "profile-fields"] as const;

/**
 * A member's public custom answers. Viewer-independent, so it is safe to warm
 * on a shared server render.
 */
export const publicProfileFieldsQueryOptions = (userId: number) =>
  queryOptions({
    queryFn: async (): Promise<ProfileFieldDisplay[]> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { userId } },
        method: "get",
        module: "users",
        path: "/profile-fields/{userId}",
      });
      if (!response.ok) {
        throw new Error(
          `The public profile fields route answered ${response.status}.`,
        );
      }

      return (await response.json()).fields;
    },
    queryKey: publicProfileFieldsQueryKey(userId),
    // The settings form changes answers while the profile is off screen.
    refetchOnMount: true,
    staleTime: RECORD_STALE_TIME,
  });

/**
 * Members-only and the owner's own answers. Browser-only and keyed by viewer,
 * so it never lands in shared HTML or another account's cache.
 */
export const viewerProfileFieldsQueryOptions = ({
  userId,
  viewerId,
}: {
  userId: number;
  viewerId: number;
}) =>
  queryOptions({
    queryFn: async (): Promise<ProfileFieldDisplay[]> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { userId } },
        method: "get",
        module: "users",
        path: "/profile-fields/{userId}/viewer",
      });
      if (!response.ok) {
        throw new Error(
          `The viewer profile fields route answered ${response.status}.`,
        );
      }

      return (await response.json()).fields;
    },
    queryKey: viewerProfileFieldsQueryKey(userId, viewerId),
    // The settings form changes answers while the profile is off screen.
    refetchOnMount: true,
    staleTime: RECORD_STALE_TIME,
  });

const fetchMyProfileFields = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "users",
    path: "/me/profile-fields",
  });
  if (!response.ok) {
    throw new Error(`The profile fields route answered ${response.status}.`);
  }

  return await response.json();
};

export type MyProfileFields = Awaited<ReturnType<typeof fetchMyProfileFields>>;

/** The signed-in member's own custom fields for inline editing. */
export const myProfileFieldsQueryOptions = (userId: number) =>
  queryOptions({
    queryFn: fetchMyProfileFields,
    queryKey: [...myProfileFieldsQueryKey(), userId] as const,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

import type { QueryClient } from "@tanstack/react-query";

import { notFound } from "@tanstack/react-router";

import type { ProfileExtensionProps } from "@/lib/profile-menu";
import type { PluginRouteOpenGraph, PluginRouteTranslator } from "@/routing";
import type { UserProfile } from "@/views/profile/profile-query";

import { isPluginProfileTabId } from "@/lib/profile-menu";
import { userBlockStatusQueryOptions } from "@/views/blocks/blocks-query";
import {
  accountStatusQueryOptions,
  memberStandingQueryOptions,
} from "@/views/moderation/warnings/warnings-api";
import { userPresenceQueryOptions } from "@/views/presence/presence-query";
import { userImagePolicyQueryOptions } from "@/views/profile/images/self-images-query";
import {
  isProfileNotFound,
  normalizeProfileNameCode,
} from "@/views/profile/profile-query";
import { profileTimelineQueryOptions } from "@/views/profile/profile-timeline-query";
import { searchFacetsQueryOptions } from "@/views/search/search-filters-query";

import { sessionQueryOptions } from "../auth/session-query";
import { memberFollowConfig } from "../follow/member";
import { contentFollowQueryOptions } from "../follow/query";
import { intlQueryOptions } from "../i18n/query";
import { REPORT_NAMESPACES } from "../moderation/report-button";
import { isSharedRenderRequest } from "../prerender";
import { warmProfileExtensions } from "./extensions";
import { userProfileQuery } from "./query";

export const PROFILE_NAMESPACES = [
  "core.follow",
  "core.global",
  "core.profile",
  "core.reactions",
  "core.search",
] as const;

/** The profile's query string: `?tab=` names the open tab, `?view=all` browses all content. */
export interface ProfileRouteSearch {
  /** A plugin tab's id; missing means Timeline. */
  tab?: string;
  /** `all`: every piece of the member's content, by type, instead of the tabs. */
  view?: "all";
}

/** Keeps `?tab=` only when it looks like a tab id (and isn't the default), and `?view=` only when it's `all`. */
export const normalizeProfileSearch = (
  input: Record<string, unknown>,
): ProfileRouteSearch => ({
  ...(typeof input.tab === "string" &&
  input.tab.length <= 64 &&
  isPluginProfileTabId(input.tab)
    ? { tab: input.tab }
    : {}),
  ...(input.view === "all" ? { view: "all" as const } : {}),
});

export interface ProfileLoaderContext {
  locale: string;
  queryClient: QueryClient;
}

export interface ProfileRouteData {
  description: string;
  nameCode: string;
  /** `og:type` `profile`, with the member's card when the API draws one. */
  openGraph: PluginRouteOpenGraph;
  title: string;
}

const ensureProfile = async (
  queryClient: QueryClient,
  nameCode: string,
): Promise<UserProfile> => {
  try {
    return await queryClient.query({
      ...userProfileQuery(nameCode),
      staleTime: "static",
    });
  } catch (error) {
    if (isProfileNotFound(error)) {
      // oxlint-disable-next-line typescript/only-throw-error
      throw notFound();
    }

    throw error;
  }
};

const readViewerSession = async (queryClient: QueryClient) => {
  if (isSharedRenderRequest()) return null;

  return (
    queryClient.getQueryData(sessionQueryOptions().queryKey) ??
    (await queryClient.query(sessionQueryOptions()).catch(() => null))
  );
};

/**
 * Warms the profile's header, stats, follow button, presence, block status,
 * moderation standing and plugin sidebar slots on the server so they render in
 * the initial HTML instead of skeletons, while starting the timeline to stream.
 * Viewer-specific queries are skipped on shared renders (prerender / page cache).
 */
const warmProfileFields = async ({
  locale,
  queryClient,
  user,
}: {
  locale: string;
  queryClient: QueryClient;
  user: UserProfile;
}): Promise<void> => {
  const shared = isSharedRenderRequest();
  const session = await readViewerSession(queryClient);
  const viewerId = session?.user?.id ?? null;
  const isOwner = viewerId === user.id;
  const isModerator = Boolean(session?.user?.isModerator);

  // Started, not awaited: the timeline streams in with the page without holding
  // up the loader. Keyed by viewer from the same session entry the screen reads.
  void queryClient
    .infiniteQuery({
      ...profileTimelineQueryOptions({
        locale,
        userId: user.id,
        viewerId,
      }),
      staleTime: "static",
    })
    .catch(() => undefined);

  const extension: ProfileExtensionProps = {
    isOwner,
    user: { id: user.id, name: user.name, nameCode: user.nameCode },
    viewerId,
  };

  const tasks: Promise<unknown>[] = [
    // Always warmed (even for guests, where queryFn resolves immediately) so
    // ProfileScreen's useSuspenseQuery never suspends into ProfilePendingSkeleton.
    queryClient
      .query({
        ...userBlockStatusQueryOptions({ userId: user.id, viewerId }),
        staleTime: "static",
      })
      .catch(() => undefined),
    // Public content facets: drives the Content count stat and plugin sidebar
    // counts (such as Forum topics & posts).
    queryClient
      .query({
        ...searchFacetsQueryOptions({
          locale,
          params: { authorIds: String(user.id) },
        }),
        staleTime: "static",
      })
      .catch(() => undefined),
    warmProfileExtensions({ extension, locale, queryClient }),
  ];

  if (!shared) {
    tasks.push(
      queryClient
        .query({
          ...userPresenceQueryOptions({ userId: user.id, viewerId }),
          staleTime: "static",
        })
        .catch(() => undefined),
    );

    if (viewerId !== null && !isOwner && user.allowFollowers !== false) {
      tasks.push(
        queryClient
          .query(
            contentFollowQueryOptions({
              config: memberFollowConfig(user.id),
              userId: viewerId,
            }),
          )
          .catch(() => undefined),
      );
    }

    if (isOwner) {
      tasks.push(
        queryClient
          .query({ ...accountStatusQueryOptions(), staleTime: "static" })
          .catch(() => undefined),
        queryClient
          .query({ ...userImagePolicyQueryOptions(), staleTime: "static" })
          .catch(() => undefined),
        queryClient
          .query({
            ...intlQueryOptions({ locale, namespaces: REPORT_NAMESPACES }),
            staleTime: "static",
          })
          .catch(() => undefined),
      );
    } else if (isModerator) {
      tasks.push(
        queryClient
          .query({
            ...memberStandingQueryOptions(user.id),
            staleTime: "static",
          })
          .catch(() => undefined),
        queryClient
          .query({
            ...intlQueryOptions({ locale, namespaces: REPORT_NAMESPACES }),
            staleTime: "static",
          })
          .catch(() => undefined),
      );
    }
  }

  await Promise.all(tasks);
};

export const loadProfileRoute = async ({
  locale,
  nameCode: raw,
  queryClient,
  t,
}: ProfileLoaderContext & {
  nameCode: string;
  t: PluginRouteTranslator;
}): Promise<ProfileRouteData> => {
  const nameCode = normalizeProfileNameCode(raw);
  if (nameCode === null) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  const user = await ensureProfile(queryClient, nameCode);
  await warmProfileFields({ locale, queryClient, user });
  const values = { name: user.name, nameCode: user.nameCode };

  return {
    description: t("core.profile.metaDesc", values),
    nameCode: user.nameCode,
    openGraph: {
      title: user.name,
      type: "profile",
      ...(user.ogImage ? { image: user.ogImage } : {}),
    },
    title: t("core.profile.title", values),
  };
};

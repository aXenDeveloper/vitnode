import type { QueryClient } from "@tanstack/react-query";

import { isAnnouncementPathAllowed } from "@vitnode/api/lib/announcements/const";

import type { AnnouncementQueryContext } from "./query";

import { sessionQueryOptions } from "../auth/session-query";
import { intlQueryOptions } from "../i18n/query";
import { isPrerenderRequest, isSharedRenderRequest } from "../prerender";
import {
  announcementsQueryOptions,
  SITE_ANNOUNCEMENT_CONTEXT,
} from "./query";

/**
 * Warms the notices of a page so they are in the HTML and nothing moves when
 * they would otherwise arrive. A shared render (cached HTML) asks as a guest,
 * so only what every guest may see is kept in it; a member's own answer is
 * read in their own render or in the browser. A build-time prerender skips
 * them - its HTML would outlive any schedule. A failure leaves the page
 * without a notice. Universal.
 *
 * @example
 * ```ts
 * import { loadAnnouncements } from "@vitnode/core/tanstack/announcements";
 *
 * await loadAnnouncements(context, {
 *   family: "forum.forums",
 *   resourceId: String(forum.id),
 * });
 * ```
 */
export const loadAnnouncements = async (
  { locale, queryClient }: { locale: string; queryClient: QueryClient },
  context: AnnouncementQueryContext = SITE_ANNOUNCEMENT_CONTEXT,
): Promise<void> => {
  if (isPrerenderRequest()) return;
  const viewerId = isSharedRenderRequest()
    ? null
    : ((await queryClient.query(sessionQueryOptions()).catch(() => null))
        ?.user?.id ?? null);

  const data = await queryClient
    .query({
      ...announcementsQueryOptions({ context, locale, viewerId }),
      staleTime: "static",
    })
    .catch(() => undefined);
  // Only a page with a notice needs its strings.
  if (data?.items.length) {
    await queryClient
      .query({
        ...intlQueryOptions({ locale, namespaces: ["core.announcements"] }),
        staleTime: "static",
      })
      .catch(() => undefined);
  }
};

/** {@link loadAnnouncements} for the site context, skipped on paths that never show notices. */
export const loadSiteAnnouncements = async (
  context: { locale: string; queryClient: QueryClient },
  pathname: string,
): Promise<void> => {
  if (!isAnnouncementPathAllowed(pathname)) return;
  await loadAnnouncements(context);
};

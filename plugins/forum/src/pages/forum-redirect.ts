import { containerRedirectUrl } from "@vitnode/api/content/containers/redirect";
import { CONFIG } from "@vitnode/api/lib/config";
import { localizeHref } from "@vitnode/core/tanstack/i18n";

import type { Forum } from "./forum-data";

import { forumHref } from "./forum-links";

/** Where the forum links to, or `null` for a normal forum and one that names itself. */
export const forumRedirect = (
  forum: Pick<Forum, "access" | "metadata" | "slug">,
  locale: string,
) => {
  const href = forum.access.canRead
    ? containerRedirectUrl(forum.metadata.redirectUrl)
    : null;
  if (!href) return null;
  const site = new URL(CONFIG.web.origin);
  const target = new URL(href, site);
  if (target.origin !== site.origin) return href;
  // Localized, so the forum's address in another language counts as itself.
  const path = localizeHref(target.pathname.replace(/\/+$/, ""), locale);
  return path === localizeHref(forumHref(forum.slug), locale) ? null : href;
};

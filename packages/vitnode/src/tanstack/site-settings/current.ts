import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { getBrowserQueryClient } from "@/lib/query-client";

import { siteSettingsQueryKey } from "./query";

const byRequest = new WeakMap<Request, null | PublicSiteSettings>();

/**
 * Remembers the settings snapshot the root loader read for this request, so
 * every route's `head` renders with the same one. A no-op in the browser,
 * where the snapshot lives in the query cache. Universal.
 */
export const rememberSiteSettings = createIsomorphicFn()
  .server((settings: null | PublicSiteSettings) => {
    try {
      byRequest.set(getRequest(), settings);
    } catch {
      // Outside a request scope - a test, a prerender pass without one.
    }
  })
  .client(() => undefined);

/**
 * The settings snapshot of the page being rendered, or `null` when none was
 * loaded (a prerender, an API outage, a host that has not adopted the root
 * loader): then the config defaults apply. Universal.
 */
export const currentSiteSettings = createIsomorphicFn()
  .server((): null | PublicSiteSettings => {
    try {
      return byRequest.get(getRequest()) ?? null;
    } catch {
      return null;
    }
  })
  .client(
    (): null | PublicSiteSettings =>
      getBrowserQueryClient()?.getQueryData<PublicSiteSettings>(
        siteSettingsQueryKey,
      ) ?? null,
  );

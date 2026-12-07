import "@tanstack/react-start/server-only";
import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { zodPublicSiteSettings } from "@vitnode/api/lib/site-settings";
import { onSiteSettingsChanged } from "@vitnode/api/lib/site-settings-signal";

import type { VitNodeConfig } from "@/vitnode.config";

import type { SiteWebManifest } from "./web-app";

import { guestRawFetcher } from "../fetcher/server";
import {
  buildSiteWebManifest,
  SITE_WEB_MANIFEST_PATH,
  WEB_MANIFEST_CONTENT_TYPE,
} from "./web-app";

/** The server entry's request handler, as `withPageCache` passes it on. */
export type SiteManifestRender = (
  request: Request,
  ...rest: never[]
) => Promise<Response> | Response;

/** A TanStack Start server entry, as `withPageCache` or `withSeo` return it. */
export interface SiteManifestServerEntry {
  fetch: (request: Request, ...rest: never[]) => Promise<Response> | Response;
}

export interface SiteManifestOptions {
  /**
   * The app's `vitNodeConfig`: `metadata` and `webApp` are the manifest's
   * defaults, and the whole manifest while the API cannot answer.
   */
  config: Pick<VitNodeConfig, "metadata" | "webApp"> & {
    /** The default language names the manifest. Defaults to the first saved. */
    i18n?: Pick<VitNodeConfig["i18n"], "defaultLocale">;
  };
}

/**
 * Seams for tests and unusual deployments. Not part of the public contract.
 *
 * @internal
 */
export interface SiteManifestInternals {
  /** Replaces the anonymous read of the public site settings route. */
  fetchSettings?: () => Promise<PublicSiteSettings>;
  /** Replaces `Date.now`. */
  now?: () => number;
}

/**
 * How long this process reuses a snapshot. A save in this process, or one a
 * separate API announces through the revalidation endpoint, drops it at once;
 * the window only bounds what another instance of a scaled-out site sees.
 */
const SNAPSHOT_TTL_MS = 15_000;
const REQUEST_TIMEOUT_MS = 5000;

const hex = (buffer: ArrayBuffer): string =>
  [...new Uint8Array(buffer)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

/** A strong validator of the exact manifest bytes. */
const etagOf = async (body: string): Promise<string> =>
  `"${hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)),
  ).slice(0, 32)}"`;

const matchesEtag = (request: Request, etag: string): boolean => {
  const header = request.headers.get("if-none-match");
  if (header === null) return false;

  return header
    .split(",")
    .some(tag => tag.trim() === "*" || tag.trim().replace(/^W\//, "") === etag);
};

/** Reads the published settings as a guest, in process when possible. */
const createSettingsFetch =
  (render: SiteManifestRender): (() => Promise<PublicSiteSettings>) =>
  async () => {
    const response = await guestRawFetcher({
      localTransport: async request => await render(request),
      method: "get",
      module: "site",
      options: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      path: "/settings",
      pluginId: "@vitnode/core",
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(
        `[VitNode] Site settings answered ${String(response.status)}.`,
      );
    }

    return zodPublicSiteSettings.parse(await response.json());
  };

/**
 * Serves `GET` and `HEAD /site.webmanifest` from the config's `metadata` and
 * `webApp` with the settings published in AdminCP → System → General. See
 * {@link withSiteManifest}. Server-only.
 */
export const createSiteManifestHandler = (
  render: SiteManifestRender,
  { config }: SiteManifestOptions,
  internals: SiteManifestInternals = {},
): SiteManifestRender => {
  const fetchSettings = internals.fetchSettings ?? createSettingsFetch(render);
  const now = internals.now ?? Date.now;
  let snapshot: null | { expiresAt: number; settings: PublicSiteSettings } =
    null;
  let pending: null | Promise<PublicSiteSettings> = null;
  // Bumped on every change, so a read that started before a save never
  // stores what it read.
  let generation = 0;

  onSiteSettingsChanged(() => {
    generation += 1;
    snapshot = null;
    pending = null;
  });

  const settingsNow = async (): Promise<PublicSiteSettings> => {
    if (snapshot !== null && snapshot.expiresAt > now()) {
      return snapshot.settings;
    }
    if (pending === null) {
      const started = generation;
      const read = fetchSettings();
      pending = read;
      void read
        .then(settings => {
          if (started === generation) {
            snapshot = { expiresAt: now() + SNAPSHOT_TTL_MS, settings };
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (pending === read) pending = null;
        });
    }

    return await pending;
  };

  const respond = async (
    request: Request,
    manifest: SiteWebManifest,
    cacheControl: string,
  ): Promise<Response> => {
    const body = JSON.stringify(manifest);
    const etag = await etagOf(body);
    const headers = {
      "cache-control": cacheControl,
      "content-type": WEB_MANIFEST_CONTENT_TYPE,
      etag,
      vary: "accept-encoding",
    };
    if (matchesEtag(request, etag)) {
      return new Response(null, { headers, status: 304 });
    }

    return new Response(request.method === "HEAD" ? null : body, {
      headers: {
        ...headers,
        "content-length": String(new TextEncoder().encode(body).byteLength),
      },
      status: 200,
    });
  };

  return async (request, ...rest) => {
    if (
      (request.method !== "GET" && request.method !== "HEAD") ||
      new URL(request.url).pathname !== SITE_WEB_MANIFEST_PATH
    ) {
      return await render(request, ...rest);
    }

    let settings: null | PublicSiteSettings = null;
    try {
      settings = await settingsNow();
    } catch (error) {
      // oxlint-disable-next-line no-console
      console.error(
        "[VitNode] The web app manifest fell back to the config defaults.",
        error,
      );
    }
    const manifest = buildSiteWebManifest({
      defaultLocale: config.i18n?.defaultLocale,
      metadata: config.metadata,
      settings,
      webApp: config.webApp,
    });

    // Browsers revalidate on every use; the ETag keeps that a `304`. The
    // config fallback of an outage is never stored anywhere.
    return await respond(
      request,
      manifest,
      settings === null ? "no-store" : "no-cache",
    );
  };
};

/**
 * Serves the web app manifest at `/site.webmanifest` - `GET` and `HEAD`, for
 * guests and signed-in visitors alike, also while the site is offline, never
 * under a locale prefix. Its name, short name, description, colors and icons
 * follow AdminCP → System → General; `id`, `start_url`, `scope` and `display`
 * stay with `vitNodeConfig.webApp`, so an installed app keeps its identity.
 *
 * - `Content-Type: application/manifest+json`, `Cache-Control: no-cache`
 *   and a strong `ETag`, answered with `304` on `If-None-Match`.
 * - The settings come from the API's public read (one cached request, no
 *   Postgres query on a cache hit) and are reused in this process until a
 *   save drops them.
 * - When the API cannot answer, the manifest is built from the config alone
 *   and sent with `Cache-Control: no-store`.
 *
 * Remove `public/site.webmanifest`: a static file is served before the
 * server entry and would shadow this route. Compose it outermost, so the page
 * cache never sees the manifest. Server-only.
 *
 * @example
 * ```ts
 * // src/server.ts
 * import handler from "@tanstack/react-start/server-entry";
 * import { withPageCache } from "@vitnode/core/tanstack/page-cache/server";
 * import { withSiteManifest } from "@vitnode/core/tanstack/site-settings/server";
 *
 * import { pageCacheBuildId, pageCacheRoutes } from "@/page-cache.gen";
 * import { vitNodeConfig } from "@/vitnode.config";
 *
 * export default withSiteManifest(
 *   withPageCache(handler, {
 *     buildId: pageCacheBuildId,
 *     config: vitNodeConfig,
 *     routes: pageCacheRoutes,
 *   }),
 *   { config: vitNodeConfig },
 * );
 * ```
 */
export const withSiteManifest = (
  entry: SiteManifestServerEntry,
  options: SiteManifestOptions,
): SiteManifestServerEntry => {
  const fetch = createSiteManifestHandler(
    async (request, ...rest) => await entry.fetch(request, ...rest),
    options,
  );

  return { fetch };
};

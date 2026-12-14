import type { ContentLocaleInvalidation } from "@vitnode/api/content/cache";
import type { ContentRevalidationRequest } from "@vitnode/api/content/server/revalidate-bridge";

import {
  contentDeliverySitemapTag,
  contentInvalidationTags,
} from "@vitnode/api/content/cache";
import {
  CONTENT_REVALIDATE_MAX_SKEW_MS,
  CONTENT_REVALIDATE_TIMESTAMP_HEADER,
  LEGAL_REVALIDATION,
  SITE_NAVIGATION_REVALIDATION,
  SITE_SETTINGS_REVALIDATION,
} from "@vitnode/api/content/server/revalidate-bridge";
import { CONFIG, isCronSecretRejected } from "@vitnode/api/lib/config";
import { LEGAL_PAGE_CACHE_TAG } from "@vitnode/api/lib/legal";
import { SITE_NAVIGATION_PAGE_CACHE_TAG } from "@vitnode/api/lib/site-navigation";
import { notifySiteNavigationChanged } from "@vitnode/api/lib/site-navigation-signal";
import { SITE_SETTINGS_PAGE_CACHE_TAG } from "@vitnode/api/lib/site-settings";
import { notifySiteSettingsChanged } from "@vitnode/api/lib/site-settings-signal";
import { invalidatePageCacheTags } from "@vitnode/api/page-cache/store.server";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === "string");

const digest = async (value: string): Promise<Uint8Array> =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );

/** Compares two secrets in constant time, through fixed-length digests. */
const sameSecret = async (
  given: string,
  expected: string,
): Promise<boolean> => {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a[index] ^ b[index];
  }

  return difference === 0;
};

/** Whether a request carries the shared `CRON_SECRET` and a recent timestamp. */
export const isTrustedContentRevalidation = async (
  request: Request,
  secret: string = CONFIG.cronJobSecret,
): Promise<boolean> => {
  if (isCronSecretRejected(secret)) return false;

  const bearer = /^Bearer (.+)$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (bearer === undefined || !(await sameSecret(bearer, secret))) {
    return false;
  }

  const sentAt = Number(
    request.headers.get(CONTENT_REVALIDATE_TIMESTAMP_HEADER),
  );

  return (
    Number.isFinite(sentAt) &&
    Math.abs(Date.now() - sentAt) <= CONTENT_REVALIDATE_MAX_SKEW_MS
  );
};

const readLocaleInvalidation = (
  entry: unknown,
): ContentLocaleInvalidation | null => {
  if (
    !isRecord(entry) ||
    typeof entry.locale !== "string" ||
    typeof entry.isPublic !== "boolean" ||
    typeof entry.wasPublic !== "boolean" ||
    !isStringArray(entry.slugs)
  ) {
    return null;
  }

  return {
    isPublic: entry.isPublic,
    locale: entry.locale,
    slugs: entry.slugs,
    wasPublic: entry.wasPublic,
  };
};

/** The body `dispatchContentRevalidation` posts, or `null`. */
export const readContentRevalidation = (
  body: unknown,
): ContentRevalidationRequest | null => {
  if (
    !isRecord(body) ||
    typeof body.contentTypeId !== "string" ||
    (typeof body.id !== "string" && typeof body.id !== "number") ||
    typeof body.isPublic !== "boolean" ||
    typeof body.wasPublic !== "boolean" ||
    !isStringArray(body.slugs) ||
    (body.mode !== "immediate" && body.mode !== "stale-while-revalidate")
  ) {
    return null;
  }

  let locales: ContentLocaleInvalidation[] | undefined;
  if (body.locales !== undefined) {
    if (!Array.isArray(body.locales)) return null;
    locales = [];
    for (const entry of body.locales) {
      const parsed = readLocaleInvalidation(entry);
      if (parsed === null) return null;
      locales.push(parsed);
    }
  }

  let delivery: ContentRevalidationRequest["delivery"];
  if (body.delivery !== undefined) {
    if (
      !isRecord(body.delivery) ||
      !isRecord(body.delivery.sitemap) ||
      typeof body.delivery.sitemap.contentChanged !== "boolean" ||
      typeof body.delivery.sitemap.indexChanged !== "boolean"
    ) {
      return null;
    }
    delivery = {
      sitemap: {
        contentChanged: body.delivery.sitemap.contentChanged,
        indexChanged: body.delivery.sitemap.indexChanged,
      },
    };
  }

  return {
    contentTypeId: body.contentTypeId,
    ...(delivery === undefined ? {} : { delivery }),
    id: body.id,
    isPublic: body.isPublic,
    ...(locales === undefined ? {} : { locales }),
    mode: body.mode,
    slugs: body.slugs,
    wasPublic: body.wasPublic,
  };
};

/**
 * The sitemap tags one revalidation expires: the same tags
 * `contentInvalidationTags` lists for it, narrowed to the content type's
 * sitemap files.
 */
export const contentRevalidationSitemapTags = (
  input: ContentRevalidationRequest,
): string[] => {
  const sitemapTags = new Set([
    contentDeliverySitemapTag(input.contentTypeId),
    ...(input.locales ?? []).map(entry =>
      contentDeliverySitemapTag(input.contentTypeId, entry.locale),
    ),
  ]);

  return contentInvalidationTags(input).filter(tag => sitemapTags.has(tag));
};

const answer = (status: number): Response =>
  new Response(null, { headers: { "cache-control": "no-store" }, status });

/** Whether a revalidation body announces a General settings save. */
export const isSiteSettingsRevalidation = (body: unknown): boolean =>
  isRecord(body) && body.kind === SITE_SETTINGS_REVALIDATION.kind;

/** Whether a revalidation body announces a Navigation save. */
export const isSiteNavigationRevalidation = (body: unknown): boolean =>
  isRecord(body) && body.kind === SITE_NAVIGATION_REVALIDATION.kind;

/** Whether a revalidation body announces a legal document version. */
export const isLegalRevalidation = (body: unknown): boolean =>
  isRecord(body) && body.kind === LEGAL_REVALIDATION.kind;

/**
 * Answers `POST /api/vitnode/content/revalidate` from an API that lists this
 * site in `content.revalidateOrigins`: checks the bearer `CRON_SECRET` in
 * constant time and the timestamp, then expires the affected sitemap files.
 * `immediate` is a hard invalidation - the old XML is never served again.
 * A General settings save hard-invalidates every page that rendered them,
 * a Navigation save every page that rendered the published menus, and an
 * announced legal version every page that rendered a current legal document.
 */
export const handleContentRevalidation = async (
  request: Request,
  ensureStore: () => void,
): Promise<Response> => {
  if (!(await isTrustedContentRevalidation(request))) return answer(403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return answer(400);
  }
  if (isSiteSettingsRevalidation(body)) {
    notifySiteSettingsChanged();
    ensureStore();
    const result = await invalidatePageCacheTags(
      [SITE_SETTINGS_PAGE_CACHE_TAG],
      { mode: "hard" },
    );

    return answer(result.status === "failed" ? 503 : 204);
  }
  if (isSiteNavigationRevalidation(body)) {
    notifySiteNavigationChanged();
    ensureStore();
    const result = await invalidatePageCacheTags(
      [SITE_NAVIGATION_PAGE_CACHE_TAG],
      { mode: "hard" },
    );

    return answer(result.status === "failed" ? 503 : 204);
  }
  if (isLegalRevalidation(body)) {
    ensureStore();
    const result = await invalidatePageCacheTags([LEGAL_PAGE_CACHE_TAG], {
      mode: "hard",
    });

    return answer(result.status === "failed" ? 503 : 204);
  }
  const input = readContentRevalidation(body);
  if (input === null) return answer(400);

  const tags = contentRevalidationSitemapTags(input);
  if (tags.length === 0) return answer(204);

  ensureStore();
  const result = await invalidatePageCacheTags(tags, {
    mode: input.mode === "immediate" ? "hard" : "soft",
  });

  return answer(result.status === "failed" ? 503 : 204);
};

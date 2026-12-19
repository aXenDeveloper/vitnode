import type {
  ContentFeedPage,
  ContentFeedUrl,
} from "@vitnode/api/content/feed";
import type { LocaleRouting } from "@vitnode/api/lib/i18n/locale-routing";

import {
  CONTENT_FEED_MEDIA_TYPES,
  CONTENT_FEED_PATH_PREFIX,
  contentFeedAtomXml,
  contentFeedEntryId,
  contentFeedId,
  contentFeedRssXml,
  parseContentFeedPath,
} from "@vitnode/api/content/feed";

import type { SeoContentFeedSource } from "./manifest";

import { guestRawFetcher } from "../fetcher/server";

/** What one `/delivery/feed` request answered. */
export type SeoContentFeedResult =
  | { page: ContentFeedPage; status: 200 }
  | { retryAfter: null | string; status: 503 }
  | { status: 404 };

export interface SeoContentFeedRequest {
  /** `null` for a content type that is not localized. */
  locale: null | string;
  /** A scope id, or `null` for the whole feed. */
  scope: null | string;
  signal?: AbortSignal;
  source: SeoContentFeedSource;
}

/**
 * Reads one feed's JSON page from the API, as a guest. Internal: the default
 * is {@link createContentFeedFetch}; tests pass their own to `withSeo`.
 *
 * @throws When the API cannot confirm its answer - a network failure, an
 * unexpected status or a body of the wrong shape.
 */
export type SeoContentFeedFetch = (
  request: SeoContentFeedRequest,
) => Promise<SeoContentFeedResult>;

/** Thrown when the feed route answers with something that is not a feed page. */
export class SeoFeedSourceError extends Error {
  constructor(message: string) {
    super(`[VitNode feeds] ${message}`);
    this.name = "SeoFeedSourceError";
  }
}

const REQUEST_TIMEOUT_MS = 10_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isUrl = (value: unknown): value is ContentFeedUrl =>
  isRecord(value) &&
  typeof value.path === "string" &&
  (value.origin === undefined || typeof value.origin === "string");

const nullableString = (value: unknown): value is null | string =>
  value === null || typeof value === "string";

/** The body of `/delivery/feed`, checked field by field rather than trusted. */
export const readContentFeedPage = (
  body: unknown,
  where: string,
): ContentFeedPage => {
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    typeof body.contentTypeId !== "string" ||
    typeof body.title !== "string" ||
    !nullableString(body.locale) ||
    !(body.link === null || isUrl(body.link)) ||
    !(
      body.scope === null ||
      (isRecord(body.scope) &&
        typeof body.scope.id === "string" &&
        typeof body.scope.title === "string")
    ) ||
    !isRecord(body.site) ||
    typeof body.site.name !== "string" ||
    !nullableString(body.site.description)
  ) {
    throw new SeoFeedSourceError(`${where} did not return a feed page.`);
  }

  for (const item of body.items as unknown[]) {
    if (
      !isRecord(item) ||
      typeof item.itemId !== "string" ||
      typeof item.title !== "string" ||
      typeof item.publishedAt !== "string" ||
      typeof item.updatedAt !== "string" ||
      !nullableString(item.summary) ||
      !nullableString(item.locale) ||
      !isUrl(item.url)
    ) {
      throw new SeoFeedSourceError(`${where} returned a malformed item.`);
    }
  }

  return body as unknown as ContentFeedPage;
};

/**
 * The default {@link SeoContentFeedFetch}: an anonymous request with no
 * cookie or `Authorization`, in process when the API is mounted here and over
 * the network to `VITNODE_API_URL` otherwise. The API reads it as a guest
 * either way, and keeps its own publication, access and offline checks.
 */
export const createContentFeedFetch =
  ({
    localTransport,
  }: {
    localTransport?: (request: Request) => Promise<Response>;
  } = {}): SeoContentFeedFetch =>
  async ({ locale, scope, signal, source }) => {
    const where = `${source.pluginId} ${source.module}${source.path}`;
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const response = await guestRawFetcher({
      localTransport,
      method: "get",
      module: source.module,
      options: {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      },
      path: source.path,
      pluginId: source.pluginId,
      query: {
        locale: locale ?? undefined,
        scope: scope ?? undefined,
      },
    });

    if (response.status === 404) {
      await response.body?.cancel();
      return { status: 404 };
    }
    if (response.status === 503) {
      await response.body?.cancel();
      return { retryAfter: response.headers.get("retry-after"), status: 503 };
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new SeoFeedSourceError(
        `${where} answered ${String(response.status)}.`,
      );
    }

    return {
      page: readContentFeedPage(await response.json(), where),
      status: 200,
    };
  };

const textResponse = (
  request: Request,
  body: string,
  status: number,
  headers: Record<string, string>,
): Response =>
  new Response(request.method === "HEAD" ? null : body, {
    headers: {
      ...headers,
      "content-length": String(new TextEncoder().encode(body).byteLength),
    },
    status,
  });

const plain = (
  request: Request,
  status: 400 | 404 | 503,
  extra: Record<string, string> = {},
): Response =>
  textResponse(
    request,
    status === 400
      ? "Bad Request\n"
      : status === 404
        ? "Not Found\n"
        : "Feed temporarily unavailable\n",
    status,
    {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      ...extra,
    },
  );

/** A strong validator of the exact bytes served: SHA-256, base64url. */
const etagOf = async (body: string): Promise<string> => {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)),
  );
  let binary = "";
  for (const byte of digest.slice(0, 18)) binary += String.fromCharCode(byte);

  return `"${btoa(binary).replaceAll("+", "-").replaceAll("/", "_")}"`;
};

const matchesEtag = (header: null | string, etag: string): boolean =>
  header !== null &&
  header
    .split(",")
    .map(tag => tag.trim().replace(/^W\//, ""))
    .some(tag => tag === "*" || tag === etag);

const absolute = (
  url: ContentFeedUrl,
  fallbackOrigin: string,
  trusted: ReadonlySet<string>,
): null | string => {
  const origin = url.origin ?? fallbackOrigin;
  if (!trusted.has(origin)) return null;

  try {
    return new URL(url.path, origin).href;
  } catch {
    return null;
  }
};

export interface SeoFeedHandlerOptions {
  fetchFeed: SeoContentFeedFetch;
  /**
   * The site's permanent feed namespace, the root of every entry id. Defaults
   * to the web origin's host when `withSeo` builds the handler.
   */
  namespace: string;
  routing: LocaleRouting;
  sources: readonly SeoContentFeedSource[];
}

/**
 * Serves `/feeds/{key}.rss|atom` and `/feeds/{key}/{scope}.rss|atom` - with
 * the site's locale prefix or domain - from the generated feed sources.
 * Answers `null` for a path that is not under `/feeds/`, so the caller can
 * pass it on.
 *
 * - The XML is built from the API's guest answer on every request, so a
 *   change in access, publication or the site's status is in the next
 *   response; nothing is stored between requests.
 * - `ETag` is a hash of the exact bytes and `If-None-Match` is compared only
 *   after the current feed is built: a `304` never outlives an access change.
 *   There is no `Last-Modified`, since no date covers access changes.
 * - `Cache-Control: public, no-cache`: the body is the same for everybody (it
 *   is a guest's), and every cache must revalidate before reusing it.
 * - An unknown key, a malformed or private scope, a query string or an
 *   unserved language is a `404` or `400` with no detail.
 */
export const createSeoFeedHandler = ({
  fetchFeed,
  namespace,
  routing,
  sources,
}: SeoFeedHandlerOptions) => {
  const byKey = new Map(sources.map(source => [source.key, source]));

  return async ({
    origin,
    request,
    url,
    webOrigin,
  }: {
    /** The trusted origin of this request: the web origin or a locale domain. */
    origin: string;
    request: Request;
    url: URL;
    webOrigin: string;
  }): Promise<null | Response> => {
    const resolved = routing.resolvePublicPathname(url.pathname, {
      host: url.host,
    });
    const internal = resolved.internalPathname;
    if (
      internal !== CONTENT_FEED_PATH_PREFIX &&
      !internal.startsWith(`${CONTENT_FEED_PATH_PREFIX}/`)
    ) {
      return null;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, {
        headers: { allow: "GET, HEAD", "cache-control": "no-store" },
        status: 405,
      });
    }

    const address = parseContentFeedPath(internal);
    const source = address ? byKey.get(address.key) : undefined;
    if (!address || !source || (address.scope !== null && !source.scoped)) {
      return plain(request, 404);
    }
    // One feed, one URL: a query string would be a second spelling of it
    // (`?scope=` beside the path, `?locale=` beside the prefix).
    if (url.search !== "") return plain(request, 400);

    // `/en/feeds/blog.rss` where English is unprefixed, or a feed on a domain
    // its language is not served from: the site's own canonical redirect.
    const redirect = routing.redirectPathnameFor(url.pathname, {
      host: url.host,
    });
    if (redirect !== undefined && redirect !== url.pathname) {
      return new Response(null, {
        headers: {
          "cache-control": "no-store",
          location: new URL(redirect, origin).href,
        },
        status: 308,
      });
    }

    const locale = source.localized ? resolved.locale : null;
    let result: SeoContentFeedResult;
    try {
      result = await fetchFeed({
        locale,
        scope: address.scope,
        signal: request.signal,
        source,
      });
    } catch (error) {
      // oxlint-disable-next-line no-console
      console.error(`[vitnode feeds] ${internal} could not be built.`, error);

      return plain(request, 503, { "retry-after": "60" });
    }

    if (result.status === 404) return plain(request, 404);
    if (result.status === 503) {
      return plain(request, 503, {
        "retry-after": result.retryAfter ?? "300",
      });
    }

    const { page } = result;
    const trusted = new Set([
      webOrigin,
      ...routing.domains.map(domain => domain.origin),
    ]);
    const selfUrl = new URL(url.pathname, origin).href;
    const alternateUrl =
      (page.link && absolute(page.link, origin, trusted)) ?? `${origin}/`;
    const entries = (
      await Promise.all(
        page.items.map(async item => {
          const link = absolute(item.url, webOrigin, trusted);
          if (link === null) return null;
          const published = new Date(item.publishedAt);
          const updated = new Date(item.updatedAt);

          return {
            id: await contentFeedEntryId({
              contentTypeId: page.contentTypeId,
              itemId: item.itemId,
              locale,
              namespace,
            }),
            published,
            summary: item.summary,
            title: item.title,
            updated: updated > published ? updated : published,
            url: link,
          };
        }),
      )
    ).filter(entry => entry !== null);

    const feedTitle =
      page.scope === null
        ? `${page.title} - ${page.site.name}`
        : `${page.scope.title} - ${page.title} - ${page.site.name}`;
    const document = {
      alternateUrl,
      author: page.site.name,
      description: page.site.description ?? feedTitle,
      entries,
      id: await contentFeedId({
        key: address.key,
        locale,
        namespace,
        scope: address.scope,
      }),
      language: page.locale,
      selfUrl,
      title: feedTitle,
    };
    const xml =
      address.format === "rss"
        ? contentFeedRssXml(document)
        : contentFeedAtomXml(document);

    const etag = await etagOf(xml);
    const headers = {
      "cache-control": "public, no-cache",
      "content-type": `${CONTENT_FEED_MEDIA_TYPES[address.format]}; charset=utf-8`,
      etag,
      // The feed is a subscription, not a page to rank.
      "x-robots-tag": "noindex",
      "x-content-type-options": "nosniff",
    };
    if (matchesEtag(request.headers.get("if-none-match"), etag)) {
      return new Response(null, { headers, status: 304 });
    }

    return textResponse(request, xml, 200, headers);
  };
};

export type SeoFeedHandler = ReturnType<typeof createSeoFeedHandler>;

import "@tanstack/react-start/server-only";
import { parseContentId } from "@vitnode/api/content/ids";
import { localeRoutingFromConfig } from "@vitnode/api/lib/i18n/locale-routing";

import type { VitNodeServerConfig } from "@/vitnode.config";

import type { SeoServerEntry } from "../seo/server";
import type { RedirectContent, RedirectContext, RedirectRule } from "./types";

import { guestRawFetcher } from "../fetcher/server";
import {
  compileRedirects,
  encodePath,
  interpolate,
  trimSlash,
  validContent,
  validPath,
} from "./matcher";

const reserved = /^\/(?:api|admin|_server|_build|_assets|_tanstack)(?:\/|$)/;

async function contentPath(
  target: RedirectContent,
  context: RedirectContext,
  entry: SeoServerEntry,
) {
  const { plugin, content, ids } = target;
  const key = String(target.id).startsWith(":")
    ? context.params[String(target.id).slice(1)]
    : String(target.id);
  if (!key || (ids && !Object.hasOwn(ids, key))) return null;
  const value = ids ? ids[key] : key;
  const id = parseContentId("bigint", value) ?? parseContentId("uuid", value);
  if (!id || !validContent(target)) return null;

  const response = await guestRawFetcher({
    localTransport: async request => await entry.fetch(request),
    method: "get",
    module: `content/${content}`,
    options: {
      // Workers accepts manual without an extra compatibility flag. A 3xx
      // from delivery is an upstream failure, never a URL to follow.
      redirect: "manual",
      signal: AbortSignal.any([context.signal, AbortSignal.timeout(5000)]),
    },
    params: { id },
    path: "/delivery/item/{id}",
    pluginId: plugin,
    query: { locale: context.locale },
  });
  if (!response.ok) {
    await response.body?.cancel();
    if ([400, 401, 403, 404].includes(response.status)) return null;
    throw new Error(
      `[VitNode redirects] Delivery answered ${String(response.status)}.`,
    );
  }
  const metadata: unknown = await response.json();
  if (
    !metadata ||
    typeof metadata !== "object" ||
    !("canonicalInternalPath" in metadata) ||
    typeof metadata.canonicalInternalPath !== "string"
  )
    return null;
  return {
    path: metadata.canonicalInternalPath,
    locale:
      "locale" in metadata && typeof metadata.locale === "string"
        ? metadata.locale
        : context.locale,
  };
}

async function resolveTarget(
  { destination }: RedirectRule,
  context: RedirectContext,
  entry: SeoServerEntry,
) {
  const target =
    typeof destination === "function"
      ? await destination(context)
      : typeof destination === "string"
        ? interpolate(destination, context.params)
        : destination;
  if (target === null) return null;
  return typeof target === "string"
    ? { path: target, locale: context.locale }
    : await contentPath(target, context, entry);
}

/**
 * Apply server-only GET and HEAD rules before the page cache. With no rules the
 * original entry is returned. Content targets always use anonymous delivery.
 * @throws When rules conflict, contain invalid patterns or form a static cycle.
 * @example
 * ```ts
 * const server = withRedirects(entry, { config: vitNodeServerConfig });
 * ```
 */
export function withRedirects(
  entry: SeoServerEntry,
  { config }: { config: VitNodeServerConfig },
): SeoServerEntry {
  if (!config.redirects?.length) return entry;
  const match = compileRedirects(config.redirects);
  const routing = localeRoutingFromConfig(config.config.i18n);

  return {
    async fetch(request, ...rest) {
      if (request.method !== "GET" && request.method !== "HEAD")
        return await entry.fetch(request, ...rest);
      const url = new URL(request.url);
      const { internalPathname, locale } = routing.resolvePublicPathname(
        url.pathname,
        { host: url.host },
      );
      const hit = reserved.test(internalPathname)
        ? null
        : match(internalPathname, url);
      if (!hit) return await entry.fetch(request, ...rest);

      const { params, rule } = hit;
      let target: Awaited<ReturnType<typeof resolveTarget>>;
      try {
        target = await resolveTarget(
          rule,
          { params, locale, signal: request.signal },
          entry,
        );
      } catch (error) {
        // oxlint-disable-next-line no-console
        console.error(
          `[VitNode redirects] The target of ${rule.source} could not be resolved.`,
          error,
        );
        return new Response(null, {
          status: 503,
          headers: { "cache-control": "no-store", "retry-after": "60" },
        });
      }
      if (
        !target ||
        !validPath(target.path) ||
        !routing.isSupportedLocale(target.locale)
      ) {
        return await entry.fetch(request, ...rest);
      }

      const { pathname, origin } = routing.publicUrlFor(
        target.path,
        target.locale,
        { host: url.host },
      );
      const location = encodePath(pathname);
      // The next request must reach a page. Check its route without invoking
      // any callback or making a second delivery request.
      if (
        !validPath(pathname) ||
        !validPath(location) ||
        trimSlash(location) === trimSlash(url.pathname) ||
        match(
          routing.deLocalizePathname(location, {
            host: origin ? new URL(origin).host : url.host,
          }),
        )
      ) {
        return await entry.fetch(request, ...rest);
      }
      return new Response(null, {
        headers: {
          location: (origin ?? "") + location,
          "cache-control": "private, no-store",
        },
        status: rule.status ?? (rule.permanent ? 308 : 307),
      });
    },
  };
}

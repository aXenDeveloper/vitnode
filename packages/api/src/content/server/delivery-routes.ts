import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentDeliveryService } from "./delivery-service";
import type { AnyContentModel, ContentModel } from "./model";

import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_TYPE,
  OG_IMAGE_WIDTH,
  ogImageBaseProps,
  ogImageResponse,
} from "../../lib/og-image";
import { setPageCacheTags } from "../../lib/page-cache";
import { buildRoute } from "../../lib/route";
import { loadSiteStatus } from "../../lib/site-status.server";
import {
  CONTENT_ACCESS_PRIVATE_HEADERS,
  contentAccessPageCacheTags,
  isContentAccessShareable,
} from "../access/server/http";
import { contentTypeName } from "../admin/labels";
import {
  CONTENT_DELIVERY_REDIRECT_STATUS,
  CONTENT_FEED_MAX_LIMIT,
  CONTENT_LOCALE_MAX_LENGTH,
  CONTENT_SITEMAP_DEFAULT_PAGE_SIZE,
  CONTENT_SITEMAP_MAX_URLS,
} from "../const";
import { ContentDeliveryNotEnabled } from "../errors";
import { contentIdParamSchema, contentIdSchema } from "../ids";
import { resolveContentPublicLocale } from "../locale";
import {
  contentOgImageEnabled,
  contentOgImageVersion,
} from "./delivery-og-image";
import { listContentLanguages } from "./language-resolver";
import { contentRecordPageCacheTags } from "./page-cache";
import { contentLocaleHeaders } from "./request-locale";
import { contentIdentifier } from "./route-helpers";

/**
 * The public delivery routes of a content type with `delivery`:
 * `/delivery/resolve/{slug}`, `/delivery/item/{id}` and `/delivery/sitemap`.
 * Mounted with its public routes.
 */
export const buildContentDeliveryRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition } = model;
  const accessModel = model as unknown as AnyContentModel;
  const name = contentTypeName(definition.id);
  const localized = definition.localization.enabled;

  const service = (c: Context): ContentDeliveryService => {
    const build = model.deliveryService;
    if (!build)
      throw new ContentDeliveryNotEnabled({ contentTypeId: definition.id });

    return build(c, { pluginId });
  };

  const serial = definition.idStrategy === "serial";
  const itemIdSchema = serial
    ? z.number().int()
    : contentIdSchema(definition.idStrategy);

  const localeQuery = localized
    ? {
        // Loose on purpose, like `publicParams.slug`: an unknown locale and a
        // malformed one are both the same "nothing here", so a stricter pattern
        // would only turn one of them into a differently-shaped 400.
        locale: z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH).optional(),
      }
    : {};

  const localeFor = async (c: Context) => {
    if (!localized) return { locale: undefined, source: "default" as const };

    const languages = await listContentLanguages(c);

    return resolveContentPublicLocale({
      acceptLanguage: c.req.header("accept-language"),
      available: languages
        .filter(language => language.isEnabled)
        .map(language => language.locale),
      defaultLocale: definition.localization.defaultLocale,
      explicit: c.req.query("locale"),
    });
  };

  const zodAlternate = z.object({
    internalPath: z.string(),
    locale: z.string(),
    origin: z.string().optional(),
    path: z.string(),
  });

  const zodSeo = z.object({
    description: z.string().nullable(),
    title: z.string().nullable(),
  });

  const zodMetadata = z.object({
    alternates: z.array(zodAlternate),
    canonicalInternalPath: z.string().nullable(),
    canonicalPath: z.string().nullable(),
    canonicalUrl: z.string().nullable().optional(),
    hreflang: z.object({
      languages: z.record(z.string(), z.string()),
      xDefault: z.string().optional(),
    }),
    isFallback: z.boolean(),
    // Nullable: delivery metadata is read off the public projection, so a content
    // type whose allowlist withholds `id` reports none rather than inventing one.
    itemId: itemIdSchema.nullable(),
    locale: z.string().nullable(),
    openGraph: zodSeo
      .extend({
        image: z
          .object({
            alt: z.string().nullable(),
            generated: z.boolean(),
            height: z.number().int().nullable(),
            type: z.string().nullable(),
            url: z.string(),
            width: z.number().int().nullable(),
          })
          .nullable(),
      })
      .nullable(),
    requestedLocale: z.string().nullable(),
    hidden: z.boolean(),
    robots: z.object({ follow: z.boolean(), index: z.boolean() }).nullable(),
    seo: zodSeo,
  });

  const zodResolution = z.discriminatedUnion("type", [
    zodMetadata.extend({ type: z.literal("content") }),
    z.object({
      location: z.string(),
      status: z.literal(CONTENT_DELIVERY_REDIRECT_STATUS),
      type: z.literal("redirect"),
    }),
    z.object({ type: z.literal("not_found") }),
  ]);

  const zodSitemapEntry = z.object({
    changeFrequency: z.string().nullable(),
    itemId: itemIdSchema,
    lastModified: z.string(),
    locale: z.string().nullable(),
    origin: z.string().optional(),
    path: z.string(),
    priority: z.number().nullable(),
  });

  const sitemapQuery = z.object({
    ...localeQuery,
    cursor: serial
      ? z.coerce.number().int().positive().optional()
      : contentIdParamSchema(definition.idStrategy).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(CONTENT_SITEMAP_MAX_URLS)
      .optional(),
  });

  const resolve = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/delivery/resolve/{slug}",
      description: `Resolve one ${name} URL to its canonical form, a redirect, or nothing`,
      request: {
        params: z.object({ slug: z.string() }),
        ...(localized ? { query: z.object(localeQuery) } : {}),
      },
      responses: {
        200: {
          content: { "application/json": { schema: zodResolution } },
          description:
            "The resolution. A `not_found` is a 200 with a body, not a 404",
        },
      },
    },
    handler: async c => {
      const resolved = await localeFor(c);
      // An explicit locale naming no language this install serves resolves to
      // nothing rather than to the default - the same rule the public detail route
      // follows, and the reason a Polish URL is never answered with English.
      if (!resolved) return c.json({ type: "not_found" as const }, 200);

      const resolution = await service(c).resolveSlug(c.req.param("slug"), {
        locale: resolved.locale,
      });

      // A resolution depends on what this viewer may read once any access
      // rule applies, so it is then nobody else's.
      const shareable = await isContentAccessShareable(c, accessModel);
      if (!shareable) {
        return c.json(resolution, 200, {
          ...CONTENT_ACCESS_PRIVATE_HEADERS,
          ...(resolution.type === "content" && resolution.hidden
            ? { "X-Robots-Tag": "noindex, nofollow" }
            : {}),
        });
      }

      if (resolution.type === "content" && !resolution.hidden) {
        setPageCacheTags(c, [
          ...contentRecordPageCacheTags(definition, resolution.itemId),
          ...contentAccessPageCacheTags(c, accessModel),
        ]);
      }

      return resolution.type === "content" && resolution.hidden
        ? c.json(resolution, 200, {
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
          })
        : c.json(resolution, 200, contentLocaleHeaders(resolved));
    },
  });

  const item = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/delivery/item/{id}",
      description: `Delivery metadata for one published ${name}`,
      request: {
        params: z.object({
          id: serial
            ? z.coerce.number().int().positive()
            : contentIdSchema(definition.idStrategy),
        }),
        ...(localized ? { query: z.object(localeQuery) } : {}),
      },
      responses: {
        200: {
          content: { "application/json": { schema: zodMetadata } },
          description: `Canonical URL, alternates and SEO metadata`,
        },
        404: { description: `${name} not found` },
      },
    },
    handler: async c => {
      const resolved = await localeFor(c);
      if (!resolved) throw notFound(name);

      const id = contentIdentifier(c, definition);
      const metadata = await service(c).findById(id, {
        locale: resolved.locale,
      });
      if (!metadata) throw notFound(name);

      if (!(await isContentAccessShareable(c, accessModel))) {
        return c.json(metadata, 200, CONTENT_ACCESS_PRIVATE_HEADERS);
      }

      setPageCacheTags(c, [
        ...contentRecordPageCacheTags(definition, id),
        ...contentAccessPageCacheTags(c, accessModel),
      ]);

      return c.json(metadata, 200, contentLocaleHeaders(resolved));
    },
  });

  const sitemap = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/delivery/sitemap",
      description: `One page of the ${name} sitemap`,
      request: { query: sitemapQuery },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                entries: z.array(zodSitemapEntry),
                nextCursor: itemIdSchema.nullable(),
              }),
            },
          },
          description: `Up to ${CONTENT_SITEMAP_MAX_URLS} public URLs, oldest record first`,
        },
        400: { description: "Invalid query parameters" },
      },
    },
    handler: async c => {
      const { cursor, limit } = sitemapQuery.parse(c.req.query());
      const resolved = await localeFor(c);
      if (!resolved) return c.json({ entries: [], nextCursor: null }, 200);

      const page = await service(c).sitemap({
        cursor,
        limit: limit ?? CONTENT_SITEMAP_DEFAULT_PAGE_SIZE,
        locale: resolved.locale,
      });

      return c.json(
        {
          // ISO strings rather than `Date`s, because this crosses a wire: the
          // OpenAPI schema says `string` and the runtime has to agree with it.
          entries: page.entries.map(entry => ({
            ...entry,
            lastModified: entry.lastModified.toISOString(),
          })),
          nextCursor: page.nextCursor,
        },
        200,
      );
    },
  });

  const zodFeedUrl = z.object({
    origin: z.string().optional(),
    path: z.string(),
  });

  const feedQuery = z
    .object({
      ...localeQuery,
      limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(CONTENT_FEED_MAX_LIMIT)
        .optional(),
      // Shaped like an id or nothing; the service decides whether it is one a
      // guest may read, and answers 404 the same way when it is not.
      scope: z
        .string()
        .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?$/)
        .optional(),
    })
    .strict();

  const feed = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/delivery/feed",
      description: `The newest public ${name} records for the RSS and Atom feeds, read as a guest whoever asks`,
      request: { query: feedQuery },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                contentTypeId: z.string(),
                items: z.array(
                  z.object({
                    itemId: z.string(),
                    locale: z.string().nullable(),
                    publishedAt: z.string(),
                    summary: z.string().nullable(),
                    title: z.string(),
                    updatedAt: z.string(),
                    url: zodFeedUrl,
                  }),
                ),
                link: zodFeedUrl.nullable(),
                locale: z.string().nullable(),
                scope: z
                  .object({ id: z.string(), title: z.string() })
                  .nullable(),
                site: z.object({
                  description: z.string().nullable(),
                  name: z.string(),
                }),
                title: z.string(),
              }),
            },
          },
          description: `Up to ${CONTENT_FEED_MAX_LIMIT} items, newest first`,
        },
        400: { description: "Invalid or unknown query parameters" },
        404: {
          description:
            "No such feed scope, one a guest may not read, or a language this install does not serve",
        },
        503: { description: "The site is offline" },
      },
    },
    handler: async c => {
      const parsed = feedQuery.safeParse(c.req.query());
      // `?scope=1&scope=2` reads as one value to Hono; the raw list says two.
      if (
        !parsed.success ||
        Object.values(c.req.queries()).some(values => (values?.length ?? 0) > 1)
      ) {
        throw new HTTPException(400, { message: "Invalid feed query." });
      }

      // A feed is what a guest sees, so an offline site has none - even when
      // staff, who may browse the offline site, ask for it.
      const status = await loadSiteStatus(c).catch(() => null);
      if (status?.offline) {
        return c.json({ error: "site_offline" as const }, 503, {
          "Cache-Control": "no-store",
        });
      }

      const { limit, scope } = parsed.data;
      const locale = (parsed.data as { locale?: string }).locale;
      const page = await service(c).feed({
        limit,
        ...(locale === undefined ? {} : { locale }),
        scope: scope ?? null,
      });
      if (!page) throw notFound(name);

      return c.json(page, 200, { "Cache-Control": "no-store" });
    },
  });

  const ogImage = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/delivery/og/{slug}",
      description: `The generated social card (og:image) of one published ${name}, by its slug`,
      request: {
        params: z.object({ slug: z.string() }),
        query: z.object({
          ...localeQuery,
          v: z.string().max(32).optional(),
        }),
      },
      responses: {
        200: {
          content: {
            [OG_IMAGE_TYPE]: {
              schema: z.string().openapi({ format: "binary", type: "string" }),
            },
          },
          description: `A ${OG_IMAGE_WIDTH} × ${OG_IMAGE_HEIGHT} PNG`,
        },
        404: { description: `No public ${name}, or cards are off` },
        503: { description: "The renderer failed; retry later" },
      },
    },
    handler: async c => {
      if (!contentOgImageEnabled(c, definition)) throw notFound(name);

      const resolved = await localeFor(c);
      if (!resolved) throw notFound(name);

      if (!(await isContentAccessShareable(c, accessModel))) {
        throw notFound(name);
      }

      const metadata = await service(c).resolveSlug(c.req.param("slug"), {
        locale: resolved.locale,
      });
      if (
        metadata.type !== "content" ||
        metadata.hidden ||
        metadata.openGraph === null
      ) {
        throw notFound(name);
      }

      const text = {
        description: metadata.openGraph.description,
        title: metadata.openGraph.title,
      };
      const base = ogImageBaseProps(c);

      return await ogImageResponse(
        c,
        {
          ...base,
          contentTypeId: definition.id,
          description: text.description,
          kind: "content",
          locale: metadata.locale,
          pluginId,
          title: text.title ?? base.siteName,
        },
        {
          template: c.get("core").ogImage.templates.get(definition.id),
          version: contentOgImageVersion(c, definition, {
            locale: metadata.locale,
            text,
          }),
        },
      );
    },
  });

  return [
    resolve,
    item,
    ...(definition.delivery.sitemap.enabled ? [sitemap] : []),
    ...(definition.delivery.feed ? [feed] : []),
    ...(definition.delivery.seo.openGraph?.generateImage ? [ogImage] : []),
  ];
};

const notFound = (singular: string): HTTPException =>
  new HTTPException(404, { message: `${singular} not found.` });

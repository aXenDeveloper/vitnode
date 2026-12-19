import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { AnyContentContainerDefinition } from "../containers/types";
import type { ContentFeedItem, ContentFeedPage, ContentFeedUrl } from "../feed";
import type { ContentIdOf } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel, ContentModel } from "./model";

import { loadApiSiteIdentity } from "../../lib/site-settings.server";
import { CONTENT_ACCESS_GUEST } from "../access/server/actor";
import { flagsForAccessGroups } from "../access/server/decide";
import { findContentAccessFamily } from "../access/server/families";
import { CONTENT_FEED_DEFAULT_LIMIT, CONTENT_FEED_MAX_LIMIT } from "../const";
import { createContentContainerService } from "../containers/server/service";
import { contentDeliveryPublicUrl } from "../delivery";
import { ContentDeliveryNotEnabled } from "../errors";
import { contentFeedSummary, contentFeedTitle } from "../feed";
import { parseContentId } from "../ids";
import { contentPublicUrl } from "../public-url";
import { findContentLanguage, listContentLanguages } from "./language-resolver";
import { contentLocaleRouting } from "./locale-routing";
import { resolveContentLocalizedValues } from "./localized-display";
import { findContentModel } from "./model";

/** What one feed request asks for. */
export interface ContentDeliveryFeedArgs {
  /** Items to return; clamped to `CONTENT_FEED_MAX_LIMIT`. */
  limit?: number;
  /** The feed's language, on a localized content type. Defaults to its default locale. */
  locale?: string;
  /** A scope id (a category or forum), or nothing for the whole feed. */
  scope?: null | string;
}

/** A resolved scope: its id, its title and the page it has, in the feed's language. */
interface FeedScope {
  id: string;
  link: ContentFeedUrl | null;
  title: string;
}

const POSITIVE_ID = /^[1-9]\d{0,15}$/;

const slugTemplate = (template: string, slug: string): string =>
  template.replace(":slug", encodeURIComponent(slug));

const localeUrl = (
  c: Context,
  internalPath: string,
  locale: null | string,
): ContentFeedUrl | null => {
  const routing = contentLocaleRouting(c);
  const url = contentPublicUrl({
    internalPath,
    locale: locale ?? routing.defaultLocale,
    routing,
  });
  if (url === null) return null;

  return url.origin === undefined
    ? { path: url.pathname }
    : { origin: url.origin, path: url.pathname };
};

/** Whether a guest may view and read `scopeId` of the family `familyId`. */
const guestReadsScope = async (
  c: Context,
  familyId: string,
  scopeId: string,
): Promise<boolean> => {
  const flags = (
    await flagsForAccessGroups(
      c,
      new Map([[scopeId, [{ family: familyId, scopeId }]]]),
      CONTENT_ACCESS_GUEST,
    )
  ).get(scopeId);

  return flags?.canView === true && flags.canRead;
};

const containerScope = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  field: string,
  scopeId: string,
  locale: null | string,
): Promise<FeedScope | null> => {
  if (!POSITIVE_ID.test(scopeId)) return null;

  const container = (
    definition.fields[field] as unknown as {
      definition: AnyContentContainerDefinition;
    }
  ).definition;
  const registered = c
    .get("core")
    ?.contentContainers.find(entry => entry.definition.id === container.id);
  if (!registered) return null;

  const service = createContentContainerService(c, {
    definition: registered.definition,
    pluginId: registered.pluginId,
  });
  const record = await service.findById(Number(scopeId));
  if (!record) return null;

  if (container.access.enabled) {
    const family = findContentAccessFamily(c, container.id);
    if (!family || !(await guestReadsScope(c, family.id, scopeId))) {
      return null;
    }
  }

  const shown = service.toPublic(record, locale ?? undefined);
  const template =
    definition.delivery.feed?.scopePath ??
    (container.delivery.enabled && container.delivery.path !== ""
      ? container.delivery.path
      : null);

  return {
    id: scopeId,
    link:
      template === null
        ? null
        : localeUrl(c, slugTemplate(template, shown.slug), locale),
    title: shown.name,
  };
};

/** The scope record's title and slug, in `locale` with the default as fallback. */
const scopeDisplay = async (
  c: Context,
  model: AnyContentModel,
  id: number | string,
  locale: null | string,
): Promise<{ slug: null | string; title: null | string }> => {
  const { definition } = model;
  const titleField: null | string = definition.admin.titleField ?? null;
  const slugField =
    Object.entries(definition.fields as Record<string, unknown>).find(
      ([, descriptor]) => (descriptor as { kind: string }).kind === "slug",
    )?.[0] ?? null;
  const wanted = [titleField, slugField].filter(
    (name): name is string => name !== null,
  );
  if (wanted.length === 0) return { slug: null, title: null };

  const columns = model.columns as Record<string, PgColumn>;
  const translationColumns = model.translationColumns as null | Record<
    string,
    PgColumn
  >;
  const values: Record<string, unknown> = {};

  const shared = wanted.filter(
    name => translationColumns?.[name] === undefined,
  );
  if (shared.length > 0) {
    const [row] = await c
      .get("db")
      .select(Object.fromEntries(shared.map(name => [name, columns[name]])))
      .from(model.table)
      .where(eq(columns.id, id))
      .limit(1);
    Object.assign(values, row ?? {});
  }

  const localized = wanted.filter(
    name => translationColumns?.[name] !== undefined,
  );
  if (localized.length > 0 && translationColumns && model.translationTable) {
    const rows = await c
      .get("db")
      .select({
        languageId: translationColumns.languageId,
        ...Object.fromEntries(
          localized.map(name => [name, translationColumns[name]]),
        ),
      })
      .from(model.translationTable)
      .where(eq(translationColumns.itemId, id));
    const languages = new Map(
      (await listContentLanguages(c)).map(language => [
        language.id,
        language.locale,
      ]),
    );
    Object.assign(
      values,
      resolveContentLocalizedValues({
        defaultLocale: definition.localization.defaultLocale,
        fields: localized,
        locale,
        translations: rows.map(row => ({
          locale: languages.get(row.languageId as number) ?? "",
          values: row,
        })),
      }),
    );
  }

  const text = (name: null | string): null | string => {
    if (name === null) return null;
    const value = values[name];

    return typeof value === "string" && value.trim() !== ""
      ? value.trim()
      : null;
  };

  return { slug: text(slugField), title: text(titleField) };
};

const relationScope = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  field: string,
  scopeId: string,
  locale: null | string,
): Promise<FeedScope | null> => {
  const descriptor = definition.fields[field];
  if (descriptor?.kind !== "relation") return null;

  const target = descriptor.target();
  const registered = findContentModel(
    c.get("core")?.contentModels ?? [],
    target.id,
  );
  const family = findContentAccessFamily(c, target.id);
  if (!registered || !family) return null;

  let parsed: unknown;
  try {
    parsed = parseContentId(target.idStrategy, scopeId);
  } catch {
    return null;
  }
  if (typeof parsed !== "number" && typeof parsed !== "string") return null;
  const id = parsed;
  if (String(id) !== scopeId) return null;

  // A scope that does not exist asks for something nobody has, so this is
  // also the existence check - and a private one reads exactly like it.
  if (!(await guestReadsScope(c, family.id, scopeId))) return null;

  const display = await scopeDisplay(c, registered.model, id, locale);
  const template = definition.delivery.feed?.scopePath ?? null;

  return {
    id: scopeId,
    link:
      template === null || display.slug === null
        ? null
        : localeUrl(c, slugTemplate(template, display.slug), locale),
    title: display.title ?? scopeId,
  };
};

const isoOf = (value: unknown): null | string => {
  const date =
    value instanceof Date
      ? value
      : typeof value === "string"
        ? new Date(value)
        : null;

  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

/**
 * The newest public records of a content type with `delivery.feed`, for
 * `/delivery/feed`. Always read as a guest, whoever is asking: published,
 * not hidden, not trashed, not scheduled for later, readable under the
 * current access rules (a Blog article needs every one of its categories to
 * be), with access and scope applied before the limit. Ordered by
 * `publishedAt` then id, newest first.
 *
 * `null` - and so a 404 - for a scope that is unknown, malformed or not
 * readable by a guest, and for a language this install does not serve: a
 * private scope answers exactly like one that never existed.
 *
 * @throws {ContentDeliveryNotEnabled} When the type has no feed.
 */
export const readContentDeliveryFeed = async <
  TDefinition extends AnyContentTypeDefinition,
>({
  args,
  c,
  model,
}: {
  args: ContentDeliveryFeedArgs;
  c: Context;
  model: ContentModel<TDefinition>;
}): Promise<ContentFeedPage | null> => {
  const { definition } = model;
  const feed = definition.delivery.feed;
  const buildPublic = model.publicService;
  if (!definition.delivery.enabled || !feed || !buildPublic) {
    throw new ContentDeliveryNotEnabled({ contentTypeId: definition.id });
  }

  const localized = definition.localization.enabled;
  let locale: null | string = null;
  if (localized) {
    const language = await findContentLanguage(
      c,
      args.locale ?? definition.localization.defaultLocale,
    );
    if (!language?.isEnabled) return null;
    locale = language.locale;
  }

  const scopeId = args.scope ?? null;
  let scope: FeedScope | null = null;
  if (scopeId !== null) {
    if (!feed.scope) return null;
    scope =
      feed.scope.kind === "container"
        ? await containerScope(c, definition, feed.scope.field, scopeId, locale)
        : await relationScope(c, definition, feed.scope.field, scopeId, locale);
    if (!scope) return null;
  }

  const limit = Math.max(
    1,
    Math.min(
      Math.floor(args.limit ?? CONTENT_FEED_DEFAULT_LIMIT),
      CONTENT_FEED_MAX_LIMIT,
    ),
  );
  const publicService = buildPublic(c);
  const filterValue: null | number | string =
    scope === null
      ? null
      : /^\d+$/.test(scope.id)
        ? Number(scope.id)
        : scope.id;
  const page = await publicService.findMany({
    actor: CONTENT_ACCESS_GUEST,
    ...(feed.scope && filterValue !== null
      ? {
          filters: {
            // A to-many relation (an article's categories) matches by
            // membership; a container field by value.
            [feed.scope.field]:
              (definition.fields[feed.scope.field] as { multiple?: boolean })
                .multiple === true
                ? { contains: filterValue }
                : filterValue,
          } as never,
        }
      : {}),
    ...(locale === null ? {} : { locale }),
    orderBy: { column: "publishedAt" as never, order: "desc" },
    query: { first: String(limit) },
  });

  const ids = page.edges
    .map(edge => (edge as Record<string, unknown>).id)
    .filter(
      (id): id is number | string =>
        typeof id === "number" || typeof id === "string",
    );
  const slugField = definition.publicApi.slugField;
  const rows =
    ids.length === 0 || !publicService.findManyByIds
      ? []
      : await publicService.findManyByIds(ids as ContentIdOf<TDefinition>[], {
          actor: CONTENT_ACCESS_GUEST,
          ...(locale === null ? {} : { locale }),
          select: [
            "id",
            slugField,
            feed.titleField,
            feed.summaryField,
            "publishedAt",
            "updatedAt",
          ],
        });
  const byId = new Map(
    rows.map(row => {
      const values = row as Record<string, unknown>;

      return [String(values.id), values] as const;
    }),
  );

  const routing = contentLocaleRouting(c);
  const items: ContentFeedItem[] = [];
  for (const id of ids) {
    const row = byId.get(String(id));
    if (!row) continue;

    const title = contentFeedTitle(row[feed.titleField]);
    const slug = row[slugField];
    const publishedAt = isoOf(row.publishedAt);
    if (title === null || typeof slug !== "string" || publishedAt === null) {
      continue;
    }

    const served =
      localized && typeof row.locale === "string" ? row.locale : locale;
    const url = contentDeliveryPublicUrl({
      definition,
      locale: served,
      routing,
      slug,
    });
    if (url === null) continue;

    const updatedAt = isoOf(row.updatedAt) ?? publishedAt;
    items.push({
      itemId: String(id),
      locale: served,
      publishedAt,
      summary: contentFeedSummary(row[feed.summaryField]),
      title,
      updatedAt: updatedAt > publishedAt ? updatedAt : publishedAt,
      url:
        url.origin === undefined
          ? { path: url.pathname }
          : { origin: url.origin, path: url.pathname },
    });
  }

  const identity = await loadApiSiteIdentity(c, locale ?? undefined);
  const listPath =
    feed.path ??
    (() => {
      const field =
        feed.scope?.kind === "container"
          ? (definition.fields[feed.scope.field] as unknown as {
              definition: AnyContentContainerDefinition;
            })
          : null;
      const container = field?.definition;

      return container?.delivery.enabled && container.delivery.indexPath !== ""
        ? container.delivery.indexPath
        : "/";
    })();

  return {
    contentTypeId: definition.id,
    items,
    link: scope?.link ?? localeUrl(c, listPath, locale),
    locale,
    scope: scope === null ? null : { id: scope.id, title: scope.title },
    site: {
      description: identity.description ?? null,
      name: identity.title,
    },
    title: feed.title,
  };
};

import type { ContentAccessActor } from "@vitnode/api/content/access/policy";
import type { RegisteredContentModel } from "@vitnode/api/content/server/model";
import type { Context } from "hono";

import { loadContentAccessActors } from "@vitnode/api/content/access/server/actor";
import { contentDeliverySeo } from "@vitnode/api/content/delivery";
import { type ContentId, parseContentIdOf } from "@vitnode/api/content/ids";
import { contentOwnOgImage } from "@vitnode/api/content/server/delivery-og-image";
import { contentDefinitionOf } from "@vitnode/api/content/server/model";
import {
  contentUrlOf,
  reportTitleOf,
} from "@vitnode/api/content/server/report-target";

import type { ContentCard, ContentReference } from "@/contract/messages";

import type { Actor } from "./viewer";

const TITLE_MAX = 200;
const EXCERPT_MAX = 160;
const UNAVAILABLE: ContentCard = { available: false };

/** What a card shows of a page its reader may open. */
export interface ChatsContextPage {
  excerpt?: null | string;
  imageUrl?: null | string;
  title: string;
  /** A path on this site. */
  url: string;
}

/** Pages of one type that are not Content Engine records, and who may open them. */
export interface ChatsContextResolver {
  pluginId: string;
  /**
   * The pages among `ids` this reader may open now, by id; leave out every
   * other one. Called once per read with all the ids it needs.
   */
  resolve: (
    c: Context,
    args: { ids: readonly string[]; reader: Actor },
  ) => Promise<ReadonlyMap<string, ChatsContextPage>>;
  type: string;
}

const resolvers = new Map<string, ChatsContextResolver>();

const typeKey = (pluginId: string, type: string): string =>
  JSON.stringify([pluginId, type]);

/**
 * Lets messages be about pages of a type the Content Engine does not know. The
 * host app calls it next to `chatsApiPlugin()`, so neither plugin depends on
 * the other. Content Engine types - forum topics, blog articles - need nothing:
 * they are read with their own public access rules.
 *
 * @example
 * ```ts
 * registerChatsContext({
 *   pluginId: "@acme/shop",
 *   type: "product",
 *   resolve: async (c, { ids, reader }) => await readProductCards(c, ids, reader),
 * });
 * ```
 */
export const registerChatsContext = (resolver: ChatsContextResolver): void => {
  resolvers.set(typeKey(resolver.pluginId, resolver.type), resolver);
};

/** The key of a reference in what {@link resolveContentCards} returns. */
export const contextKey = (reference: ContentReference): string =>
  JSON.stringify([reference.pluginId, reference.type, reference.id]);

const cut = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

const cardOf = (
  { pluginId, type }: ContentReference,
  page: ChatsContextPage,
): ContentCard => ({
  available: true,
  excerpt: page.excerpt ? cut(page.excerpt, EXCERPT_MAX) : null,
  imageUrl: page.imageUrl ?? null,
  pluginId,
  title: cut(page.title, TITLE_MAX),
  type,
  url: page.url,
});

/** Records of one content type through its public reads, as `actor`: one batch, whatever the number. */
const resolveRecords = async (
  c: Context,
  { model }: RegisteredContentModel,
  {
    actor,
    ids,
    locale,
  }: {
    actor: ContentAccessActor;
    ids: readonly string[];
    locale: string | undefined;
  },
): Promise<Map<string, ChatsContextPage>> => {
  const definition = contentDefinitionOf(model);
  const service = model.publicService?.(c);
  const pages = new Map<string, ChatsContextPage>();
  if (!definition.publicApi.enabled || !service?.findManyByIds) return pages;
  const parsed = ids
    .map(id => parseContentIdOf(definition, id))
    .filter((id): id is ContentId => id !== null);
  if (parsed.length === 0) return pages;

  const { seo } = definition.delivery;
  const titleField =
    definition.search.titleField || definition.admin.titleField;
  const { slugField } = definition.publicApi;
  const imageField = seo.openGraph?.imageField ?? null;
  const rows = (await service.findManyByIds(parsed, {
    actor,
    locale,
    select: [
      "id",
      slugField,
      titleField,
      seo.titleField,
      seo.fallbackTitleField,
      seo.descriptionField,
      seo.fallbackDescriptionField,
      imageField,
    ].filter((name): name is string => typeof name === "string"),
  })) as Record<string, unknown>[];

  await Promise.all(
    rows.map(async row => {
      const served = typeof row.locale === "string" ? row.locale : null;
      const text = contentDeliverySeo(definition, row);
      const title =
        (titleField ? reportTitleOf(row[titleField]) : null) ?? text.title;
      const url = contentUrlOf(c, definition, {
        locale: served,
        slug: row[slugField],
      });
      if (!title || !url) return;
      const image = imageField
        ? await contentOwnOgImage(c, definition, row, served)
        : null;
      pages.set(String(row.id), {
        excerpt: text.description?.replace(/\s+/g, " ") ?? null,
        imageUrl: image?.image.url ?? null,
        title,
        url,
      });
    }),
  );

  return pages;
};

/**
 * What each referenced page looks like to `reader` right now, by
 * {@link contextKey}. Read with their current roles every time, never the
 * sender's: a page that was deleted, hidden, or closed to them comes back as
 * `{ available: false }` with nothing about it. One read per type.
 */
export const resolveContentCards = async (
  c: Context,
  reader: Actor,
  references: readonly ContentReference[],
): Promise<Map<string, ContentCard>> => {
  const cards = new Map<string, ContentCard>(
    references.map(reference => [contextKey(reference), UNAVAILABLE]),
  );
  if (cards.size === 0) return cards;
  const actor = (await loadContentAccessActors(c, [reader.id])).get(reader.id);
  if (!actor) return cards;
  const locale = c.get("user")?.language;
  const byType = Map.groupBy(references, reference =>
    typeKey(reference.pluginId, reference.type),
  );

  await Promise.all(
    [...byType].map(async ([key, group]) => {
      const [{ pluginId, type }] = group;
      const ids = [...new Set(group.map(reference => reference.id))];
      const custom = resolvers.get(key);
      const entry = c
        .get("core")
        .contentModels.find(
          item =>
            item.pluginId === pluginId &&
            contentDefinitionOf(item.model).id === type,
        );
      try {
        const pages = custom
          ? await custom.resolve(c, { ids, reader })
          : entry
            ? await resolveRecords(c, entry, { actor, ids, locale })
            : new Map<string, ChatsContextPage>();
        for (const reference of group) {
          const page = pages.get(reference.id);
          if (page) cards.set(contextKey(reference), cardOf(reference, page));
        }
      } catch (error) {
        // One plugin's failure must not take the conversation down with it.
        await c
          .get("log")
          .error(
            `Chats could not read ${type} of ${pluginId}: ${error instanceof Error ? error.name : "unknown error"}`,
          );
      }
    }),
  );

  return cards;
};

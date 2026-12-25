import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import type { ContentAccessActor } from "@/content/access/policy";

/** Thrown at startup when an analytics source is misconfigured. */
export class AnalyticsRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalyticsRegistryError";
  }
}

/**
 * Whose report is being built. `all` (a root admin) sees every section;
 * everyone else sees what `actor`'s roles may read on the site, so a private
 * forum never reaches a report of an admin who cannot open it.
 */
export interface AnalyticsViewer {
  actor: ContentAccessActor;
  all: boolean;
}

/** A part of the site items are filed under: a forum, a blog category. */
export interface AnalyticsSection {
  /** Site path, or `null` when it has no page. */
  href: null | string;
  /** Unique within the source's `sectionsKey`. */
  id: string;
  /** In the request's language. */
  label: string;
}

/** What one source counts for one viewer. */
export interface AnalyticsSourceRead {
  /**
   * A parenthesized `select` with exactly these columns, holding only items
   * that are public right now (published, not hidden, not deleted, not
   * scheduled) and that `viewer` may see:
   *
   * - `"itemId"` - the raw primary key column. Never cast it: core compares it
   *   with views and reactions, and a cast would hide the primary key index;
   * - `"publishedAt"` timestamp - the original publication, never null;
   * - `"authorIds"` integer[] - distinct, empty when unknown;
   * - `"sectionIds"` text[] - only sections in `sections`; may be empty.
   *
   * Keep it a plain select (joins and correlated subqueries, no `distinct`,
   * `group by` or `limit`), so Postgres pushes the report's date filter into it.
   */
  items: SQL;
  /**
   * For a root source whose items are questions people answer: the same rows
   * and pushdown rule as `items`, with
   *
   * - `"itemId"`, `"publishedAt"` and `"sectionIds"` as in `items`;
   * - `"firstReplyAt"` timestamp or null - the earliest visible reply by
   *   somebody other than the author, whenever it came;
   * - `"answerable"` boolean - filed where answers can be accepted;
   * - `"solved"` boolean - has a live, visible accepted answer now.
   */
  questions?: SQL;
  /** Something of this source is left out because `viewer` may not see it. */
  restricted: boolean;
  /** The sections `viewer` may see, in display order. */
  sections: readonly AnalyticsSection[];
}

export interface AnalyticsItemLabel {
  /** Site path of the item, or `null`. */
  href: null | string;
  title: string;
}

/**
 * A kind of content Advanced Analytics counts. Core knows nothing about
 * forums or articles: each plugin says what is public, who wrote it and where
 * it is filed, and core does the counting. Create it with
 * {@link defineAnalyticsSource}.
 */
export interface AnalyticsSourceDefinition {
  /**
   * The content type the items are records of. Its views, reactions and
   * reports are matched by this id, and only admins holding its AdminCP
   * `can_view` permission get the source.
   */
  contentTypeId: string;
  /**
   * Titles and links of `ids`, for the ranked list. Skip ids `viewer` may not
   * see; core only asks for ids `items` returned. One batch, never per id.
   */
  describe: (
    c: Context,
    args: { ids: readonly string[]; viewer: AnalyticsViewer },
  ) => Promise<ReadonlyMap<string, AnalyticsItemLabel>>;
  /** Stable, lowercase; part of URLs and exports, so never rename it. */
  id: string;
  /** `root` starts something (a topic, an article); `reply` answers one. */
  kind: "reply" | "root";
  /** Builds the SQL; runs once per report. Return `null` when unavailable. */
  read: (
    c: Context,
    viewer: AnalyticsViewer,
  ) => Promise<AnalyticsSourceRead | null>;
  /**
   * Sources of one plugin with the same key share their sections, so topics
   * and replies of one forum add up in one row. Defaults to `id`.
   */
  sectionsKey?: string;
}

export interface RegisteredAnalyticsSource {
  definition: AnalyticsSourceDefinition;
  pluginId: string;
}

/** The `analytics` option of `buildApiPlugin`. */
export interface AnalyticsPluginConfig {
  sources?: readonly AnalyticsSourceDefinition[];
}

/** Every source of the installed plugins, in registration order. */
export interface AnalyticsRegistry {
  sources: RegisteredAnalyticsSource[];
}

const ID_PATTERN = /^[a-z][a-z0-9_-]{0,39}$/;

const assertId = (value: string, what: string) => {
  if (!ID_PATTERN.test(value)) {
    throw new AnalyticsRegistryError(
      `Analytics ${what} "${value}" must start with a lowercase letter and use only lowercase letters, digits, "-" and "_", up to 40 characters.`,
    );
  }
};

/**
 * Validates an analytics source when the module loads. Server-only.
 *
 * @example
 * ```ts
 * import { defineAnalyticsSource } from "@vitnode/api/analytics";
 * import { sql } from "drizzle-orm";
 *
 * export const recipesSource = defineAnalyticsSource({
 *   id: "recipes",
 *   contentTypeId: "kitchen.recipe",
 *   kind: "root",
 *   read: async () => ({
 *     items: sql`(select r.id as "itemId", r."publishedAt",
 *       array[r.author] as "authorIds", array[]::text[] as "sectionIds"
 *       from kitchen_recipes r
 *       where r.status = 'published' and r."publishedAt" <= now())`,
 *     restricted: false,
 *     sections: [],
 *   }),
 *   describe: async (c, { ids }) => await recipeTitles(c, ids),
 * });
 * ```
 *
 * @throws {AnalyticsRegistryError} When `id` or `sectionsKey` is malformed.
 */
export const defineAnalyticsSource = (
  definition: AnalyticsSourceDefinition,
): AnalyticsSourceDefinition => {
  assertId(definition.id, "source id");
  if (definition.sectionsKey !== undefined) {
    assertId(definition.sectionsKey, "sectionsKey");
  }

  return definition;
};

/** `{pluginId}:{id}`: names a source in URLs, reports and exports. */
export const analyticsSourceKey = ({
  definition,
  pluginId,
}: RegisteredAnalyticsSource): string => `${pluginId}:${definition.id}`;

/** `{pluginId}:{sectionsKey}.{section id}`: names a section. */
export const analyticsSectionKey = (
  { definition, pluginId }: RegisteredAnalyticsSource,
  sectionId: string,
): string =>
  `${pluginId}:${definition.sectionsKey ?? definition.id}.${sectionId}`;

/**
 * @throws {AnalyticsRegistryError} When a plugin registers an id twice, two
 * sources count the same content type, or a content type is not registered.
 */
export const validateAnalyticsRegistry = (
  sources: readonly RegisteredAnalyticsSource[],
  contentTypeIds: ReadonlySet<string>,
): AnalyticsRegistry => {
  const keys = new Set<string>();
  const counted = new Map<string, string>();
  for (const source of sources) {
    const key = analyticsSourceKey(source);
    const { contentTypeId } = source.definition;
    if (keys.has(key)) {
      throw new AnalyticsRegistryError(
        `Analytics source "${key}" is registered twice.`,
      );
    }
    keys.add(key);
    const other = counted.get(contentTypeId);
    if (other) {
      throw new AnalyticsRegistryError(
        `Analytics sources "${other}" and "${key}" both count "${contentTypeId}", so its items would count twice.`,
      );
    }
    counted.set(contentTypeId, key);
    if (!contentTypeIds.has(contentTypeId)) {
      throw new AnalyticsRegistryError(
        `Analytics source "${key}" counts "${contentTypeId}", which no installed plugin registers in an AdminCP module.`,
      );
    }
  }

  return { sources: [...sources] };
};

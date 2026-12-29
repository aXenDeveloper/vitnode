import type { Context } from "hono";

import type { ContentSitemapChange } from "../cache";
import type { ContentId } from "../ids";
import type { ContentLocaleRouting } from "../public-url";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";
import type { ContentSlugHistoryModel } from "./slug-history-model";

import { contentDeliveryPath } from "../delivery";
import { createContentSlugHistoryModel } from "./slug-history-model";

export interface ContentDeliveryOutcome {
  /** The path the record answers to after this mutation. */
  canonicalPath: null | string;
  itemId: ContentId;
  /** `null` when the slug is shared - see `core_content_slug_history`. */
  locale: null | string;
  /** The path it answered to before, when the mutation moved it. */
  previousPath: null | string;
  previousSlug: null | string;

  redirectCreated: boolean;

  sitemap: ContentSitemapChange;
  /** The slug the record answers to now, or `null` once it is deleted. */
  slug: null | string;
  /** Whether the canonical URL is different from what it was. */
  slugChanged: boolean;
}

export interface ContentDeliveryTransition {
  /** Whether the record is publicly reachable *after* the mutation. */
  isPublic: boolean;
  itemId: ContentId;
  /** `null` when the slug is shared. */
  languageId: null | number;
  /** The canonical locale code, or `null` when the slug is shared. */
  locale: null | string;
  previousSlug: null | string;
  slug: null | string;
  /** Whether it was publicly reachable *before*. */
  wasPublic: boolean;
}

export const applyContentDeliveryWrite = async ({
  definition,
  routing,
  slugHistory,
  transition,
  tx,
}: {
  definition: AnyContentTypeDefinition;
  routing: ContentLocaleRouting;
  /** `null` for a content type with `delivery` but no `redirects`. */
  slugHistory: ContentSlugHistoryModel | null;
  transition: ContentDeliveryTransition;
  tx: ContentDatabase;
}): Promise<ContentDeliveryOutcome> => {
  const {
    isPublic,
    itemId,
    languageId,
    locale,
    previousSlug,
    slug,
    wasPublic,
  } = transition;
  const pathFor = (value: null | string): null | string =>
    value === null
      ? null
      : contentDeliveryPath({ definition, locale, routing, slug: value });

  const canonicalPath = pathFor(slug);
  const previousPath = pathFor(previousSlug);
  const slugChanged =
    previousSlug !== null && slug !== null && previousSlug !== slug;

  let redirectCreated = false;

  if (slugHistory !== null) {
    const leavingService = slugChanged || slug === null || !isPublic;

    // The lazy bootstrap. A record published before this table existed has no
    // row in it, so its first move would find nothing to retire and the old URL
    // would be forgotten. A migration cannot backfill it: the database does not
    // record which historical slugs were ever public. This mutation holds the
    // row on both sides of its own write, so `wasPublic` proves the address was
    // reachable; a `null` `previousPath` never was addressable.
    // `ensureCurrent` rather than `reserve`: a row already on file stays as it
    // is, so a retired address is never resurrected here.
    if (
      wasPublic &&
      previousSlug !== null &&
      previousPath !== null &&
      leavingService
    ) {
      await slugHistory.ensureCurrent(tx, {
        itemId,
        languageId,
        locale,
        path: previousPath,
        slug: previousSlug,
      });
    }

    if (slugChanged && previousSlug !== null) {
      const { retired } = await slugHistory.retire(tx, {
        itemId,
        languageId,
        slug: previousSlug,
      });
      // A retired row proves the URL was live: only a publish, a slug change on
      // a public record or the bootstrap above writes one.
      redirectCreated = retired;
    }

    if (isPublic && slug !== null && canonicalPath !== null) {
      // Reserved whenever the record is public now, moved slug or not: this is
      // also the publish path. Idempotent for an unchanged slug, and it throws
      // when another record owns the address.
      await slugHistory.reserve(tx, {
        itemId,
        languageId,
        locale,
        path: canonicalPath,
        slug,
      });
    } else if (slug !== null && slug !== previousSlug) {
      // A draft's new slug is checked but not reserved: a draft has no public
      // URL to claim, but "that address is taken" is better heard at save than
      // at publish.
      await slugHistory.assertAvailable(tx, {
        itemId,
        languageId,
        locale,
        slug,
      });
    }
  }

  return {
    canonicalPath,
    itemId,
    locale,
    previousPath: slugChanged ? previousPath : null,
    previousSlug: slugChanged ? previousSlug : null,
    redirectCreated,
    sitemap: {
      // A no-op update returns before the delivery step, so any mutation that
      // gets here and was or is public changed the file, `<lastmod>` included.
      contentChanged: wasPublic || isPublic,
      // Only appearing or disappearing changes how many files an index lists.
      indexChanged: wasPublic !== isPublic,
    },
    slug,
    slugChanged,
  };
};

/** Builds the history model a content type with `delivery` writes through. */
export const contentSlugHistoryFor = ({
  c,
  definition,
  pluginId,
}: {
  c: Context;
  definition: AnyContentTypeDefinition;
  pluginId: string;
}): ContentSlugHistoryModel | null =>
  definition.delivery.enabled && definition.delivery.redirects.enabled
    ? createContentSlugHistoryModel({ c, definition, pluginId })
    : null;

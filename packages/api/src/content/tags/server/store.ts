import type { ContentId } from "../../ids";
import type { ContentAdvancedStore } from "../../server/advanced-store";
import type { ContentDatabase } from "../../server/service";
import type { AnyContentTypeDefinition } from "../../types";

import { contentIdKey } from "../../ids";
import { prepareCollectionWrite } from "../../server/advanced-store";
import { contentTagsWithinLimit } from "../normalize";
import {
  assertAssignableContentTags,
  assertContentTagLimit,
  canonicalContentTagIds,
  readContentTags,
  writeContentTags,
} from "./associations";

/** The name a record's tags travel under in write payloads and snapshots. */
export const CONTENT_TAGS_KEY = "tags";

/** The tag ids in a stored or submitted `tags` value; `[]` for anything else. */
export const contentTagIdsOf = (value: unknown): number[] =>
  Array.isArray(value)
    ? value.filter(
        (id): id is number =>
          typeof id === "number" && Number.isSafeInteger(id),
      )
    : [];

const withoutTags = (
  patch: Record<string, unknown>,
): Record<string, unknown> => {
  const { [CONTENT_TAGS_KEY]: _tags, ...rest } = patch;

  return rest;
};

const wantsTags = (only: readonly string[] | undefined): boolean =>
  only === undefined || only.includes(CONTENT_TAGS_KEY);

const innerOnly = (
  only: readonly string[] | undefined,
): readonly string[] | undefined =>
  only?.filter(name => name !== CONTENT_TAGS_KEY);

/**
 * Wraps a content type's collection store so `tags` behaves like one more
 * collection: written in the record's own transaction by every create, update,
 * approval and restore, read back by `load`, and snapshotted with revisions.
 *
 * The active tags and the suggestions waiting for staff are read and
 * replaced; associations with archived tags stay, so restoring the tag brings
 * them back. Readers never get the values loaded here - public reads take
 * active tags only. `fields` is unchanged - `tags` is not a declared field,
 * and code that walks the field list must not meet it.
 *
 * `max` is the limit in force, by default the definition's own.
 */
export const withContentTagsStore = (
  inner: ContentAdvancedStore,
  definition: AnyContentTypeDefinition,
  max: number = definition.tags.max,
): ContentAdvancedStore => {
  if (!definition.tags.enabled) return inner;

  const contentTypeId = definition.id;
  const idsOf = async (db: ContentDatabase, itemId: ContentId) =>
    (
      (
        await readContentTags(db, contentTypeId, [contentIdKey(itemId)], {
          includePending: true,
        })
      ).get(contentIdKey(itemId)) ?? []
    ).map(tag => tag.id);

  const prepareTags = async (
    tx: ContentDatabase,
    itemId: ContentId,
    patch: Record<string, unknown>,
  ): Promise<null | number[]> => {
    if (!Object.hasOwn(patch, CONTENT_TAGS_KEY)) return null;
    const ids = contentTagIdsOf(patch[CONTENT_TAGS_KEY]);
    await assertAssignableContentTags(tx, contentTypeId, ids);

    const current = await idsOf(tx, itemId);
    assertContentTagLimit({ contentTypeId, current, ids, max });

    return current.length === ids.length &&
      current.every((id, index) => id === ids[index])
      ? null
      : ids;
  };

  const write = async (
    tx: ContentDatabase,
    itemId: ContentId,
    ids: readonly number[],
  ) => {
    await writeContentTags(tx, {
      contentTypeId,
      ids,
      itemKey: contentIdKey(itemId),
    });
  };

  return {
    enabled: true,
    fields: inner.fields,
    targetTable: inner.targetTable,
    membershipCondition: inner.membershipCondition,

    diff: async (tx, itemId, patch) => {
      const fields = inner.enabled
        ? await inner.diff(tx, itemId, withoutTags(patch))
        : [];
      const tags = await prepareTags(tx, itemId, patch);

      return tags ? [...fields, CONTENT_TAGS_KEY] : fields;
    },

    load: async (itemId, database, only) => {
      const innerFields = innerOnly(only);
      const values =
        inner.enabled && (innerFields === undefined || innerFields.length > 0)
          ? await inner.load(itemId, database, innerFields)
          : {};
      if (!wantsTags(only)) return values;

      return { ...values, [CONTENT_TAGS_KEY]: await idsOf(database, itemId) };
    },

    loadMany: async (itemIds, database, only) => {
      const innerFields = innerOnly(only);
      const loaded =
        inner.enabled && (innerFields === undefined || innerFields.length > 0)
          ? await inner.loadMany(itemIds, database, innerFields)
          : new Map<ContentId, Record<string, unknown>>();
      if (!wantsTags(only)) return loaded;

      const tags = await readContentTags(
        database,
        contentTypeId,
        itemIds.map(contentIdKey),
        { includePending: true },
      );
      const result = new Map<ContentId, Record<string, unknown>>();
      for (const itemId of itemIds) {
        result.set(itemId, {
          ...loaded.get(itemId),
          [CONTENT_TAGS_KEY]: (tags.get(contentIdKey(itemId)) ?? []).map(
            tag => tag.id,
          ),
        });
      }

      return result;
    },

    prepareRestore: async (tx, itemId, patch) => {
      const prepared = inner.enabled
        ? await inner.prepareRestore(tx, itemId, withoutTags(patch))
        : { missingRelations: [], patch: withoutTags(patch) };
      if (!Object.hasOwn(patch, CONTENT_TAGS_KEY)) return prepared;

      // A tag merged since the revision was taken restores as the tag it was
      // merged into; an archived or deleted one stops the restore, like a
      // relation target that is gone.
      const wanted = contentTagIdsOf(patch[CONTENT_TAGS_KEY]);
      const canonical = await canonicalContentTagIds(tx, wanted);
      const missing = wanted.filter(id => (canonical.get(id) ?? null) === null);
      const ids = [...new Set(wanted.flatMap(id => canonical.get(id) ?? []))];
      // A version with more tags than the limit now allows doesn't fit either.
      if (missing.length === 0 && ids.length > max) {
        const current = await idsOf(tx, itemId);
        if (!contentTagsWithinLimit({ current, ids, max })) {
          const kept = new Set(current);
          missing.push(...ids.filter(id => !kept.has(id)));
        }
      }

      return {
        missingRelations: [
          ...prepared.missingRelations,
          ...(missing.length > 0
            ? [{ field: CONTENT_TAGS_KEY, ids: missing }]
            : []),
        ],
        patch: { ...prepared.patch, [CONTENT_TAGS_KEY]: ids },
      };
    },

    prepareWrite: async (tx, itemId, patch) => {
      const collections = await prepareCollectionWrite(
        inner.enabled ? inner : undefined,
        tx,
        itemId,
        withoutTags(patch),
      );
      // One connection: a transaction runs its queries in order anyway.
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const tags = await prepareTags(tx, itemId, patch);
      if (!tags) return collections;

      return {
        fields: [...collections.fields, CONTENT_TAGS_KEY],
        apply: async () => {
          await collections.apply();
          await write(tx, itemId, tags);
        },
      };
    },

    write: async (tx, itemId, patch) => {
      const fields = inner.enabled
        ? await inner.write(tx, itemId, withoutTags(patch))
        : [];
      const tags = await prepareTags(tx, itemId, patch);
      if (!tags) return fields;

      await write(tx, itemId, tags);

      return [...fields, CONTENT_TAGS_KEY];
    },
  };
};

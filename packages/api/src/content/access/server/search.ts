import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, inArray } from "drizzle-orm";

import type { ContentId } from "../../ids";
import type { ContentAccessActor } from "../policy";
import type { ContentAccessScopeRef } from "./source";

import { contentIdKey, parseContentId } from "../../ids";
import { contentDefinitionOf, findContentModel } from "../../server/model";
import { resolveContentAccessActor } from "./actor";
import {
  contentAccessAllowedScopes,
  listContentAccessFamilies,
} from "./families";
import {
  contentAccessCondition,
  contentAccessSourceOf,
  contentRecordAccessScopes,
} from "./source";

/** How a scope is written into the search index: `family:scopeId`. */
export const contentSearchAccessToken = ({
  family,
  scopeId,
}: ContentAccessScopeRef): string => `${family}:${scopeId}`;

function* scopedSearchGroups<T extends { itemType: string }>(
  c: Context,
  items: readonly T[],
) {
  const models = c.get("core")?.contentModels ?? [];
  for (const [itemType, group] of Map.groupBy(items, item => item.itemType)) {
    const model = findContentModel(models, itemType)?.model;
    if (model && contentAccessSourceOf(c, model))
      yield { group, itemType, model };
  }
}

/**
 * Stamps each document of an access-controlled content type with the scopes
 * its record is filed in right now, read from the database. Every index write
 * goes through here, whatever built the document. Server-only.
 */
export const withContentSearchAccessScopes = async <
  TDoc extends {
    accessScopes?: readonly string[];
    itemId: ContentId;
    itemType: string;
  },
>(
  c: Context,
  docs: readonly TDoc[],
): Promise<TDoc[]> => {
  const tokens = new Map<TDoc, string[]>();
  await Promise.all(
    [...scopedSearchGroups(c, docs)].map(async ({ model, group }) => {
      const scopes = await contentRecordAccessScopes(c, model, [
        ...new Set(group.map(doc => doc.itemId)),
      ]);
      for (const doc of group) {
        const id = contentIdKey(doc.itemId);
        // A deleted record must never look like an unscoped document.
        tokens.set(
          doc,
          scopes.get(id)?.map(contentSearchAccessToken) ?? [`:missing:${id}`],
        );
      }
    }),
  );
  return docs.map(doc => {
    const accessScopes = tokens.get(doc);
    return accessScopes ? { ...doc, accessScopes } : doc;
  });
};

/**
 * The scope tokens the viewer may read, for a search query: a document is
 * kept only when every token it carries is in the list. `null` when nothing
 * restricts the viewer (no access families, or the system actor) - no filter at
 * all. Server-only.
 */
export const contentSearchAllowedScopes = async (
  c: Context,
  actor?: ContentAccessActor,
): Promise<null | string[]> => {
  const families = listContentAccessFamilies(c);
  if (!families.length) return null;
  const who = actor ?? (await resolveContentAccessActor(c));
  if (who.kind === "member" && who.system) return null;

  const allowed = await Promise.all(
    families.map(async family => ({
      family: family.id,
      ...(await contentAccessAllowedScopes(c, {
        action: "read",
        actor: who,
        family,
      })),
    })),
  );
  if (allowed.every(group => group.all)) return null;
  // A restricted query still needs all tokens for every fully open family.
  const tokens: string[] = [];
  for (const { ids, family } of allowed) {
    for (const id of ids) tokens.push(`${family}:${id}`);
  }
  return tokens;
};

/**
 * Which of `hits` the viewer may read, checked against the content tables now
 * - not against what the index remembers. A document indexed before its
 * record moved into a restricted scope, or before a role was taken away, is
 * dropped here. Hits of item types without access rules pass. Server-only.
 */
export const verifyContentSearchHits = async <
  THit extends { itemId: ContentId | string; itemType: string },
>(
  c: Context,
  hits: readonly THit[],
): Promise<{ dropped: THit[]; kept: THit[] }> => {
  let actor: ContentAccessActor | undefined;
  const readable = new Map<string, Set<string>>();
  for (const { model, itemType, group } of scopedSearchGroups(c, hits)) {
    actor ??= await resolveContentAccessActor(c);
    if (actor.kind === "member" && actor.system)
      return { dropped: [], kept: [...hits] };
    const condition = await contentAccessCondition(c, model, "read", actor);
    const ids = new Set<ContentId>();
    const { idStrategy } = contentDefinitionOf(model);
    for (const hit of group) {
      const id = parseContentId(idStrategy, hit.itemId);
      if (id !== null) ids.add(id);
    }
    if (!condition) {
      readable.set(itemType, new Set([...ids].map(contentIdKey)));
      continue;
    }
    const columns = model.columns as Record<string, PgColumn>;
    const table: PgTable = model.table;
    const rows =
      ids.size === 0
        ? []
        : await c
            .get("db")
            .select({ id: columns.id })
            .from(table)
            .where(and(inArray(columns.id, [...ids]), condition));
    readable.set(
      itemType,
      new Set(rows.map(row => contentIdKey(row.id as ContentId))),
    );
  }

  const kept: THit[] = [];
  const dropped: THit[] = [];
  for (const hit of hits) {
    const allowed = readable.get(hit.itemType);
    if (!allowed || allowed.has(contentIdKey(hit.itemId))) {
      kept.push(hit);
    } else {
      dropped.push(hit);
    }
  }

  return { dropped, kept };
};

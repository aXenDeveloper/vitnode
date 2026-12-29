import type { Context } from "hono";

import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type { ContentDatabase } from "./service";

import { requireContentId } from "../ids";
import { isContentReferenceCollection } from "../paths";
import { CONTENT_TAGS_KEY } from "../tags/server/store";
import { contentDefinitionOf } from "./model";

/** The fields a member may send on create or edit. */
export const contentPublicWriteFields = ({
  publicWrite,
}: AnyContentTypeDefinition): string[] => [
  ...new Set([...publicWrite.create.fields, ...publicWrite.update.fields]),
];

/**
 * The values of a stored record a member wrote, as a submission keeps them:
 * collections and tags included, tags as bare ids.
 */
export const contentPublicWriteValues = async (
  c: Context,
  model: AnyContentModel,
  row: Record<string, unknown>,
  tx?: ContentDatabase,
): Promise<Record<string, unknown>> => {
  const definition = contentDefinitionOf(model);
  const fields = contentPublicWriteFields(definition);
  const tagged = definition.tags.enabled;
  const stored = [
    ...fields.filter(name =>
      isContentReferenceCollection(definition.fields[name]),
    ),
    ...(tagged ? [CONTENT_TAGS_KEY] : []),
  ];
  const collections: Record<string, unknown> =
    stored.length > 0
      ? await model
          .service(c)
          .advancedFields(
            requireContentId(definition.idStrategy, row.id, definition.id),
            stored,
            { tx },
          )
      : {};

  return {
    ...Object.fromEntries(
      fields.map(name => [name, collections[name] ?? row[name] ?? null]),
    ),
    ...(tagged
      ? { [CONTENT_TAGS_KEY]: collections[CONTENT_TAGS_KEY] ?? [] }
      : {}),
  };
};

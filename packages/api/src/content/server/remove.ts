import type { Context } from "hono";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentEditorialOutcome } from "./editorial-service";
import type { AnyContentModel } from "./model";

import { resolveContentActor } from "./actor";
import { contentEditorialEffects } from "./editorial-effects";
import { emitContentEvent } from "./emit";
import { withHttpErrors } from "./http-errors";
import { resetContentLiveRecord } from "./live/hooks";
import { contentDefinitionOf } from "./model";
import { contentPublicStateOf } from "./page-cache";
import { syncContentSearch } from "./search-sync";

/**
 * Deletes one record with every follow-up the generated AdminCP `DELETE` route
 * runs: the final revision of an editorial type, the `deleted` event, the
 * search document and the live editing room. For server code that removes
 * records in bulk, such as a container delete that takes its content with it.
 * Server-only.
 *
 * @returns `false` when the record no longer existed.
 * @throws {HTTPException} `409` while other content still references the
 * record through a restricting relation.
 */
export const deleteContentRecord = async (
  c: Context,
  { model, pluginId }: { model: AnyContentModel; pluginId: string },
  id: ContentId,
): Promise<boolean> => {
  const definition = contentDefinitionOf(model);
  const errors = { contentTypeId: definition.id, itemId: id, structured: true };

  if (definition.editorial.enabled && model.editorialService) {
    const current = (await model.service(c).findById(id)) as null | {
      version?: unknown;
    };
    if (!current) return false;

    const editorial = model.editorialService(c, { pluginId });
    const result: ContentEditorialOutcome<AnyContentTypeDefinition> | null =
      await withHttpErrors(
        "delete",
        async () =>
          await editorial.delete(id, {
            actor: resolveContentActor(c),
            // The version just read: an edit landing in between is a conflict,
            // never a delete of something nobody saw.
            expectedVersion:
              typeof current.version === "number" ? current.version : 1,
          }),
        errors,
      );
    if (!result) return false;

    await contentEditorialEffects(c, definition, result, { model, pluginId });
    await resetContentLiveRecord(
      c,
      { contentTypeId: definition.id, itemId: id },
      "deleted",
    );

    return true;
  }

  const row = await withHttpErrors(
    "delete",
    async () =>
      (await model.service(c).delete(id)) as null | Record<string, unknown>,
    errors,
  );
  if (!row) return false;

  await emitContentEvent(
    c,
    definition,
    "deleted",
    { contentId: id },
    {
      pluginId,
      publicState: contentPublicStateOf(definition, row, null),
      row,
    },
  );
  await syncContentSearch(c, definition, {
    operation: "delete",
    pluginId,
    row,
  });

  return true;
};

import { and, eq } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_content_workflows as history } from "../../database/content-workflows";
import { contentIdKey } from "../ids";

export const workflowKey = (contentTypeId: string, id: ContentId) =>
  and(
    eq(history.contentTypeId, contentTypeId),
    eq(history.itemId, contentIdKey(id)),
  );

export const deleteContentWorkflow = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  id: ContentId,
) => {
  if (definition.workflow) {
    await tx.delete(history).where(workflowKey(definition.id, id));
  }
};

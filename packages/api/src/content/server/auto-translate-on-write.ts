import type { Context } from "hono";

import type { EnvVitNode } from "../../middlewares/global.middleware";
import type { ContentEventAction } from "../events";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentPublicState } from "./page-cache";

import { runAfterResponse } from "../../lib/after-response";
import { isStaff } from "../../lib/check-staff-permission";
import { queueRecordAutoTranslations } from "../../lib/content-translation/service";
import { describeError } from "../../lib/error-details";
import { contentIdKey } from "../ids";
import { logContentFailure } from "./effects-log";

const TRANSLATING_ACTIONS: ReadonlySet<ContentEventAction> = new Set([
  "created",
  "published",
  "unhidden",
  "updated",
]);

const translatedFieldsChanged = (
  fields: readonly string[],
  action: ContentEventAction,
  payload: object,
): boolean => {
  if (action !== "updated") return true;
  if (!("changedFields" in payload) || !Array.isArray(payload.changedFields)) {
    return true;
  }

  const translated = new Set(fields);

  return (payload.changedFields as unknown[]).some(
    field => typeof field === "string" && translated.has(field),
  );
};

/**
 * The member whose hourly translation limit the write counts against. Staff and
 * writes without a member (AdminCP, cron, imports) have none.
 */
const limitedWriterId = async (c: Context): Promise<null | number> => {
  const user = c.get("user");
  if (!user) return null;
  const isTrusted =
    (await isStaff(c, { type: "admin", userId: user.id })) ||
    (await isStaff(c, { type: "moderator", userId: user.id }));

  return isTrusted ? null : user.id;
};

export const queueContentAutoTranslations = (
  c: Context,
  {
    action,
    contentId,
    definition,
    payload,
    publicState,
  }: {
    action: ContentEventAction;
    contentId: ContentId;
    definition: AnyContentTypeDefinition;
    payload: object;
    publicState?: ContentPublicState;
  },
): void => {
  if (!definition.autoTranslate.enabled) return;
  if (!TRANSLATING_ACTIONS.has(action)) return;
  if (publicState && !publicState.isPublic) return;
  const fields = definition.autoTranslate.fields.map(field => field.name);
  if (!translatedFieldsChanged(fields, action, payload)) return;

  runAfterResponse(
    c,
    (async () =>
      await queueRecordAutoTranslations(c as Context<EnvVitNode>, {
        contentTypeId: definition.id,
        fields,
        ids: [contentIdKey(contentId)],
        writerId: await limitedWriterId(c),
      }))().catch(async (error: unknown) => {
      await logContentFailure(
        c,
        `[Content translation] ${definition.id}: translations of a written record were not queued (${describeError(error)}). Readers queue them on demand.`,
        "warn",
      );
    }),
  );
};

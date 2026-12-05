import type { DemoContext } from "../types";

import { api, CORE_PLUGIN } from "./client";

/** The spam reason, or the first one that needs no details; `null` without any. */
export const reportReason = async ({
  admin,
  log,
}: DemoContext): Promise<null | string> => {
  const result = await admin.request<{
    reasons: { code: string; requiresDetails: boolean }[];
  }>(api(CORE_PLUGIN, "/moderation/reasons"));
  if (!result.ok) {
    log(
      `report reasons: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 200)}; skipping reports`,
    );

    return null;
  }
  const list = result.data.reasons;
  const reason =
    list.find(item => /spam/i.test(item.code)) ??
    list.find(item => !item.requiresDetails) ??
    list[0];
  if (!reason) log("no report reasons configured: skipping reports");

  return reason?.code ?? null;
};

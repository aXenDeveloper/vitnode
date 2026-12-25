import type { DemoContext } from "../types";
import type { Client } from "./client";

import { answerOf, api, CORE_PLUGIN } from "./client";

/** The spam reason, or the first one that needs no details; `null` without any. */
export const reportReason = async ({
  admin,
  log,
}: DemoContext): Promise<null | string> => {
  const result = await admin.request<{
    reasons: { code: string; requiresDetails: boolean }[];
  }>(api(CORE_PLUGIN, "/moderation/reasons"));
  if (!result.ok) {
    log(`report reasons: ${answerOf(result)}; skipping reports`);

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

/** What the public write API answers for a post or an edit. */
export interface WrittenRecord {
  /** The submission waiting for, or refused by, a moderator. */
  approval?: null | { status: string };
  id: number;
  /** `draft` while a new post waits for approval. */
  status?: string;
  version?: number;
}

/** Whether a new post, or an edit of a published one, waits for a moderator. */
export const isHeld = ({ approval, status }: WrittenRecord): boolean =>
  approval?.status === "pending" ||
  (status !== undefined && status !== "published");

/**
 * Staff approve a held post or edit, from the site like a moderator. Demo
 * accounts are brand new, so the new-member link rules hold their posts with
 * links, embeds or photos. Returns the version the author edits next:
 * approving makes a new one.
 */
export const approveHeld = async (
  { member }: DemoContext,
  {
    author,
    contentTypeId,
    id,
    path,
  }: {
    author: Client;
    contentTypeId: string;
    id: number;
    /** The content type's public API, e.g. `/api/@vitnode/forum/content/topics`. */
    path: string;
  },
): Promise<number> => {
  const staff = member("staff").client;
  const queue = await staff.send<{ items: { id: number; itemId: string }[] }>(
    `${api(CORE_PLUGIN, "/moderation/approvals")}?contentTypeId=${contentTypeId}&pageSize=100`,
  );
  const item = queue.items.find(entry => entry.itemId === String(id));
  if (!item) {
    throw new Error(
      `${contentTypeId} ${String(id)} is held, but not in the approval queue.`,
    );
  }
  const submission = api(
    CORE_PLUGIN,
    `/moderation/approvals/${String(item.id)}`,
  );
  // Approving names the revision that was read, like the moderator's dialog.
  const { revision } = await staff.send<{ revision: string }>(submission);
  await staff.send(`${submission}/approve`, {
    body: { revision },
    method: "POST",
  });
  const { version } = await author.send<WrittenRecord>(
    `${path}/${String(id)}/edit`,
  );

  return version ?? 1;
};

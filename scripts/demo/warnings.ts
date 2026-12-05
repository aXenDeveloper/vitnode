/**
 * The demo's warning reasons, and the warnings staff hand out for the posts
 * the data marks with `warning`. Reasons go through the AdminCP API (reusing
 * any with the same English title); warnings through the ModCP API as the
 * admin's own user session, like a moderator acting from the site, so the
 * member gets the notification and the reports about the post are resolved.
 */
import { randomUUID } from "node:crypto";

import type { Client } from "./lib/client";
import type { DemoContext } from "./types";

import { api, CORE_PLUGIN } from "./lib/client";
import { richText } from "./lib/rich-text";

const REASONS_ADMIN = api(CORE_PLUGIN, "/admin/warnings/reasons");
const WARNINGS = api(CORE_PLUGIN, "/moderation/warnings");

export interface DemoWarningReason {
  description: string;
  /** `null`: the points never expire. */
  expiresAfterHours: null | number;
  key: string;
  /** The default message the warn form starts from, and the one the demo sends. */
  message: string;
  points: number;
  title: string;
}

export const DEMO_WARNING_REASONS: readonly DemoWarningReason[] = [
  {
    key: "spam",
    title: "Spam or advertising",
    description: "Selling or promoting a shop outside the marketplace threads.",
    message:
      "Your post advertised a shop, which the community guidelines do not allow. Please read them before posting again: repeated spam gets the account suspended.",
    points: 3,
    expiresAfterHours: null,
  },
  {
    key: "conduct",
    title: "Disrespectful behaviour",
    description: "Insults or put-downs aimed at other members.",
    message:
      "Disagreeing is fine, talking down to other members is not. Please keep it friendly: everyone started with sour shots.",
    points: 1,
    expiresAfterHours: 30 * 24,
  },
];

/** A moderator warns the author of a post. */
export interface DemoWarning {
  /** What the member reads, in the syntax of `lib/rich-text.ts`. Unset: the reason's message. */
  message?: string;
  /** Visible to staff only. */
  note?: string;
  /** Key of a reason in {@link DEMO_WARNING_REASONS}. */
  reason: string;
}

interface ReasonEdge {
  enabled: boolean;
  id: number;
  title: { languageCode: string; value: string }[];
}

/**
 * Creates the reasons in {@link DEMO_WARNING_REASONS}, or turns back on a
 * disabled one with the same English title. Returns their ids by key; ids it
 * created or turned on go to `onEnabled`, so cleanup can turn them off again
 * (reasons cannot be deleted).
 */
export const seedDemoWarningReasons = async ({
  admin,
  log,
  onEnabled,
}: {
  admin: Client;
  log: (line: string) => void;
  onEnabled: (id: number) => Promise<void>;
}): Promise<Map<string, number>> => {
  const ids = new Map<string, number>();
  const listed = await admin.request<{ reasons: ReasonEdge[] }>(REASONS_ADMIN);
  if (!listed.ok) {
    log(
      `warning reasons: ${String(listed.status)} ${JSON.stringify(listed.data).slice(0, 200)}; skipping warnings`,
    );

    return ids;
  }

  let created = 0;
  for (const reason of DEMO_WARNING_REASONS) {
    const found = listed.data.reasons.find(edge =>
      edge.title.some(
        entry => entry.languageCode === "en" && entry.value === reason.title,
      ),
    );
    if (found) {
      if (!found.enabled) {
        await admin.send(`${REASONS_ADMIN}/${String(found.id)}`, {
          body: { enabled: true },
          method: "PATCH",
        });
        await onEnabled(found.id);
      }
      ids.set(reason.key, found.id);
      continue;
    }

    const { id } = await admin.send<{ id: number }>(REASONS_ADMIN, {
      body: {
        description: [{ languageCode: "en", value: reason.description }],
        enabled: true,
        expiresAfterHours: reason.expiresAfterHours,
        message: [{ languageCode: "en", value: reason.message }],
        points: reason.points,
        title: [{ languageCode: "en", value: reason.title }],
      },
      method: "POST",
    });
    await onEnabled(id);
    ids.set(reason.key, id);
    created++;
  }
  log(
    `warning reasons: ${String(DEMO_WARNING_REASONS.length)} (${String(DEMO_WARNING_REASONS.length - created)} already existed)`,
  );

  return ids;
};

/** Turns off the reasons a run created or turned on; their warnings keep them. */
export const cleanupDemoWarningReasons = async (
  admin: Client,
  ids: readonly number[],
  log: (line: string) => void,
): Promise<void> => {
  if (ids.length === 0) return;
  for (const id of ids) {
    const result = await admin.request(`${REASONS_ADMIN}/${String(id)}`, {
      body: { enabled: false },
      method: "PATCH",
    });
    if (!result.ok && result.status !== 404) {
      log(
        `warning reason ${String(id)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
      );
    }
  }
  log(`warning reasons turned off: ${String(ids.length)}`);
};

/**
 * Warns `userId` for a post, as the staff member. With `reportId` the warning
 * answers that report and resolves it. Returns the warning's id, or `null`
 * (logged) when the reason is missing or the server refuses.
 */
export const issueDemoWarning = async (
  context: DemoContext,
  {
    content,
    reportId,
    userId,
    warning,
  }: {
    content: { pluginId: string; targetId: number; targetType: string };
    reportId?: number;
    userId: number;
    warning: DemoWarning;
  },
): Promise<null | number> => {
  const reason = DEMO_WARNING_REASONS.find(item => item.key === warning.reason);
  if (!reason) throw new Error(`No demo warning reason "${warning.reason}".`);
  // Unset when the reasons could not be set up; that was logged already.
  const reasonId = context.warningReasons.get(warning.reason);
  if (reasonId === undefined) return null;

  const result = await context.member("staff").client.request<{
    warningId: number;
  }>(WARNINGS, {
    body: {
      content: { ...content, targetId: String(content.targetId) },
      idempotencyKey: `demo-${randomUUID()}`,
      message: [
        {
          languageCode: "en",
          value: richText(warning.message ?? reason.message, context.mention),
        },
      ],
      reasonId,
      ...(reportId === undefined ? {} : { reportId, resolveReport: true }),
      staffNote: warning.note ? richText(warning.note, context.mention) : null,
      userId,
    },
    method: "POST",
  });
  if (!result.ok) {
    context.log(
      `warning for ${content.targetType} ${String(content.targetId)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
    );

    return null;
  }

  return result.data.warningId;
};

import type { Context } from "hono";

import type { SanctionImpact } from "@/lib/moderation/sanctions/policy";

import { findSanctions, forgetSanctions } from "../sanctions/load";

/** The suspension that keeps an account restricted right now. */
export interface ActiveSuspension {
  /** The latest end among active suspensions; `null` while any is indefinite. */
  endsAt: Date | null;
  /** Active suspensions of the member's roles, apart: the ids are of another table. */
  roleSanctionIds: number[];
  /** Active suspensions of the account itself. */
  sanctionIds: number[];
}

export const suspensionOf = (
  impacts: readonly SanctionImpact[],
): ActiveSuspension | null => {
  const suspension = impacts.find(impact => impact.type === "suspension");
  if (!suspension) return null;
  const idsOf = (scope: "account" | "role") =>
    suspension.sources
      .filter(source => source.scope === scope)
      .map(source => source.id);

  return {
    endsAt: suspension.endsAt,
    roleSanctionIds: idsOf("role"),
    sanctionIds: idsOf("account"),
  };
};

/**
 * The account's active suspension at server time, or `null` - its own and the
 * ones it inherits from its roles. Each is checked against its own timestamps,
 * so a temporary one stops applying the moment it ends - no scheduled job
 * involved. Read from the database once per request. Server-only.
 */
export const findActiveSuspension = async (
  c: Context,
  userId: number,
  now: Date = new Date(),
): Promise<ActiveSuspension | null> =>
  suspensionOf(await findSanctions(c, userId, { now }));

/**
 * Forgets what this request read about sanctions and, with `disconnect`, closes
 * the member's open WebSocket connections on every instance. Call it after a
 * change commits.
 */
export const forgetSuspension = (
  c: Context,
  userId: number,
  { disconnect }: { disconnect: boolean },
): void => {
  forgetSanctions(c);
  if (disconnect) c.get("realtime").closeUserConnections(userId);
};

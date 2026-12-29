import type { SanctionType } from "@/lib/moderation/warnings";

import { isSanctionActiveAt, SANCTION_TYPES } from "@/lib/moderation/warnings";

/** Where a sanction was placed. Ids are only unique within one scope. */
export type SanctionScope = "account" | "role";

/** One sanction that applies to a member now. */
export interface ActiveSanction {
  endsAt: Date | null;
  id: number;
  /** The role it was placed on; `null` for one on the account. */
  roleId: null | number;
  scope: SanctionScope;
  startsAt: Date;
  type: SanctionType;
}

/** Every active sanction of one type, put together. */
export interface SanctionImpact {
  /** The latest end among `sources`; `null` while any is indefinite. */
  endsAt: Date | null;
  sources: ActiveSanction[];
  type: SanctionType;
}

/** The latest of `ends`; `null` while any is indefinite. Browser-safe. */
export const latestSanctionEnd = (
  ends: readonly (Date | null)[],
): Date | null => {
  const times = ends.flatMap(end => (end === null ? [] : [end.getTime()]));

  return times.length < ends.length ? null : new Date(Math.max(...times));
};

/**
 * Puts a member's sanctions together: one entry per type that applies at
 * `now`, strongest first. The first is what they feel; a weaker one keeps
 * working once it is over. Pure and browser-safe.
 */
export const summarizeSanctions = (
  sanctions: readonly ActiveSanction[],
  now: Date,
): SanctionImpact[] =>
  SANCTION_TYPES.flatMap(type => {
    const sources = sanctions.filter(
      sanction =>
        sanction.type === type &&
        isSanctionActiveAt({ ...sanction, revokedAt: null }, now),
    );
    if (sources.length === 0) return [];

    return [
      {
        endsAt: latestSanctionEnd(sources.map(source => source.endsAt)),
        sources,
        type,
      },
    ];
  });

/**
 * What a member's sanctions mean for their own content: new records, replies
 * and edits. `allowed` grants nothing - roles, containers and filters still
 * decide.
 */
export type ContentAuthorStanding = "allowed" | "approval" | "refused";

export const contentAuthorStandingOf = (
  impacts: readonly SanctionImpact[],
): ContentAuthorStanding => {
  const strongest = impacts[0]?.type;
  if (strongest === undefined) return "allowed";

  return strongest === "content_approval" ? "approval" : "refused";
};

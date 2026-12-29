import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import { resolveTermsStanding } from "@/lib/legal";
import {
  loadLegalSnapshot,
  readAcceptedTermsVersions,
} from "@/lib/legal.server";

import { zodTermsStanding } from "./schema";

/** A member's legal state, as the session carries it. Private: never cached. */
export const zodMemberLegalStatus = z.object({
  terms: zodTermsStanding,
});

export type MemberLegalStatus = z.output<typeof zodMemberLegalStatus>;

/** A member's Terms standing, from an authoritative read. Server-only. */
export const loadMemberLegalStatus = async (
  c: Context,
  user: { id: number },
): Promise<MemberLegalStatus> => {
  const snapshot = await loadLegalSnapshot(c);
  const terms = snapshot.terms.effective
    ? resolveTermsStanding(
        snapshot.terms,
        await readAcceptedTermsVersions(c.get("db"), user.id),
      )
    : ({ status: "inactive" } as const);

  return { terms };
};

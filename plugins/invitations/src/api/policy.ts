import { createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

/** The fragment is a 256-bit capability. The database only contains a digest. */
export const issueToken = () => randomBytes(32).toString("base64url");
export const digestToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
// Tie address checks to the secret as well to avoid storing a searchable list of mailboxes.
export const bindAddress = (token: string, email: string) =>
  createHmac("sha256", token).update(email.trim().toLowerCase()).digest("hex");

export const invitationInput = z
  .object({
    email: z.email().max(254).optional(),
    roleId: z.number().int().min(1).max(2147483647).nullable(),
    days: z.number().int().min(1).max(90),
    maxUses: z.number().int().min(1).max(1000),
  })
  .strict()
  .refine(input => !input.email || input.maxUses === 1);

export const tokenInput = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
  .strict();

interface Window {
  expiresAt: Date;
  revokedAt: Date | null;
  maxUses: number;
  uses: number;
}

/** Status precedence is shared by the admin list and the transaction holding the invitation lock. */
export const statusOf = (
  link: Window,
  now: Date,
): "revoked" | "full" | "expired" | "open" => {
  if (link.revokedAt) return "revoked";
  if (link.uses >= link.maxUses) return "full";
  if (link.expiresAt <= now) return "expired";
  return "open";
};

export const matchesRecipient = (
  token: string,
  emailHash: string | null,
  member: { email: string; emailVerified: boolean },
  emailEnabled: boolean,
) =>
  emailHash === null ||
  (emailEnabled &&
    member.emailVerified &&
    bindAddress(token, member.email) === emailHash);

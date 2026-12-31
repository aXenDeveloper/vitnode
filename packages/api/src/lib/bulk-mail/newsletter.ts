import type { Context } from "hono";

import { and, eq, ne } from "drizzle-orm";

import { core_users } from "@/database/users";
import { userUpdatedEvent } from "@/events/users";
import { CONFIG } from "@/lib/config";
import { signToken, verifyToken } from "@/lib/crypto/signed-token";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";

/** Purpose of the token in every newsletter's unsubscribe link. Never expires. */
export const NEWSLETTER_UNSUBSCRIBE_PURPOSE = "newsletter_unsubscribe";

/** Purpose of the token behind the unsubscribe page's Undo button. */
export const NEWSLETTER_RESUBSCRIBE_PURPOSE = "newsletter_resubscribe";

/** Path of the one-click endpoint under the API's `/api` mount (RFC 8058). */
export const NEWSLETTER_ONE_CLICK_PATH =
  "/@vitnode/core/users/newsletter/unsubscribe";

/** How long the unsubscribe page's Undo works. */
export const NEWSLETTER_UNDO_SECONDS = 7 * 24 * 60 * 60;

/**
 * A member's unsubscribe links: the page a person opens and the one-click
 * endpoint mail providers call (RFC 8058), both carrying the same token.
 */
export const newsletterUnsubscribeLinks = async (
  c: Context,
  userId: number,
): Promise<{ oneClickUrl: string; pageUrl: string }> => {
  const token = await signToken(c, {
    purpose: NEWSLETTER_UNSUBSCRIBE_PURPOSE,
    sub: userId,
  });
  const query = `token=${encodeURIComponent(token)}`;

  return {
    oneClickUrl: `${CONFIG.api.origin.replace(/\/$/, "")}/api${NEWSLETTER_ONE_CLICK_PATH}?${query}`,
    pageUrl: new URL(`/newsletter/unsubscribe?${query}`, CONFIG.web).href,
  };
};

/** The headers that make Gmail and Outlook show their own unsubscribe button. */
export const newsletterUnsubscribeHeaders = (
  oneClickUrl: string,
): Record<string, string> => ({
  "List-Unsubscribe": `<${oneClickUrl}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
});

/** The user id a token was signed for, or `null`. */
export const verifyNewsletterToken = async (
  c: Context,
  token: string,
  purpose:
    | typeof NEWSLETTER_RESUBSCRIBE_PURPOSE
    | typeof NEWSLETTER_UNSUBSCRIBE_PURPOSE,
): Promise<null | number> => {
  const result = await verifyToken(c, token, { purpose });
  if (!result) return null;

  return typeof result.sub === "number" && Number.isSafeInteger(result.sub)
    ? result.sub
    : null;
};

/** A token for the Undo button, valid for {@link NEWSLETTER_UNDO_SECONDS}. */
export const signNewsletterUndoToken = async (
  c: Context,
  userId: number,
): Promise<string> =>
  await signToken(c, {
    expiresInSeconds: NEWSLETTER_UNDO_SECONDS,
    purpose: NEWSLETTER_RESUBSCRIBE_PURPOSE,
    sub: userId,
  });

/**
 * Turns a member's newsletter on or off. An opt-in records
 * `newsletterConsentAt`. Emits `user.updated` only when the value changed.
 *
 * @returns `false` when the account does not exist.
 */
export const setNewsletterSubscription = async (
  c: Context,
  userId: number,
  subscribed: boolean,
): Promise<boolean> => {
  const db = c.get("db");
  const [changed] = await db
    .update(core_users)
    .set({
      newsletter: subscribed,
      ...(subscribed ? { newsletterConsentAt: new Date() } : {}),
    })
    .where(
      and(eq(core_users.id, userId), ne(core_users.newsletter, subscribed)),
    )
    .returning({ email: core_users.email, name: core_users.name });

  if (!changed) {
    const [exists] = await db
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    return exists !== undefined;
  }

  await invalidateSessionCacheForUser(c, userId);
  await c.get("events").emit(userUpdatedEvent, {
    email: changed.email,
    name: changed.name,
    userId,
  });

  return true;
};

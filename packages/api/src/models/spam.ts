/** What a spam check is about. */
export type SpamCheckKind = "content" | "profile" | "sign_up";

/** A spam service's answer. `unknown` means it could not tell. */
export type SpamVerdict = "ham" | "spam" | "unknown";

/**
 * What VitNode sends a spam service. Stored with an approval submission for
 * 30 days (IP included) so a moderator's decision can be reported back with
 * the same data.
 */
export interface SpamCheckInput {
  email?: string;
  /** The client IP of the request, or the sign-up IP for a member. */
  ip: string;
  kind: SpamCheckKind;
  locale?: string;
  /** The display name of the member, or the name they sign up with. */
  name?: string;
  /** Plain text: rich text is flattened first. */
  text?: string;
  /** The page the text will appear on, when known. */
  url?: string;
  userAgent?: string;
}

/** A spam service's verdict on one {@link SpamCheckInput}. */
export interface SpamCheckResult {
  /** The service's own confidence, when it gives one. */
  score?: number;
  verdict: SpamVerdict;
}

/**
 * What a spam service adapter implements (e.g. `@vitnode/akismet`,
 * `@vitnode/stopforumspam`); set it as the API config's `spam.adapter`.
 * Server-only.
 *
 * `check` runs inside the write it judges with a 3-second limit: throw or
 * take longer and the write goes ahead as if the service said `unknown`, so
 * a service outage never stops the forum. Return `unknown` for kinds the
 * service does not handle.
 *
 * @example
 * ```ts
 * import type { SpamApiPlugin } from "@vitnode/api/models/spam";
 *
 * export const mySpamService = ({ apiKey }: { apiKey: string }): SpamApiPlugin => ({
 *   name: "my-service",
 *   check: async input => {
 *     if (input.kind !== "content") return { verdict: "unknown" };
 *     const res = await fetch("https://spam.example.com/check", {
 *       method: "POST",
 *       headers: { authorization: `Bearer ${apiKey}` },
 *       body: JSON.stringify({ text: input.text, ip: input.ip }),
 *     });
 *     const { spam } = (await res.json()) as { spam: boolean };
 *
 *     return { verdict: spam ? "spam" : "ham" };
 *   },
 * });
 * ```
 */
export interface SpamApiPlugin {
  /**
   * Checks a sign-up, a post or profile text. Called with an `AbortSignal`
   * that fires when VitNode stops waiting.
   */
  check: (
    input: SpamCheckInput,
    options: { signal: AbortSignal },
  ) => Promise<SpamCheckResult>;
  /** Shown in the AdminCP and stored with the reasons, e.g. `akismet`. */
  name: string;
  /**
   * Optional: feeds a moderator's decision back, so services that learn get
   * better. Runs in a background task; throw to have it retried.
   */
  report?: (
    input: SpamCheckInput & { verdict: "ham" | "spam" },
  ) => Promise<void>;
}

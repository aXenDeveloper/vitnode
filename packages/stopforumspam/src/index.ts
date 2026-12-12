import type { SpamApiPlugin } from "@vitnode/api/models/spam";

const CHECK_API = "https://api.stopforumspam.org/api";
const REPORT_API = "https://www.stopforumspam.com/add.php";

export interface StopForumSpamAdapterOptions {
  /**
   * Your StopForumSpam API key. Only needed to report spammers back
   * (`report`); checks are free and need no key.
   */
  apiKey?: string;
  /**
   * Also look up the username. Names are reused by real people far more than
   * IPs and emails, so this is off by default.
   */
  checkUsername?: boolean;
  /**
   * How sure StopForumSpam has to be, 0-100, before a sign-up counts as spam.
   * Defaults to `50`.
   */
  minConfidence?: number;
}

interface LookupField {
  appears?: number;
  confidence?: number;
}

interface LookupResponse {
  email?: LookupField;
  error?: string;
  ip?: LookupField;
  success?: number;
  username?: LookupField;
}

/**
 * StopForumSpam: checks sign-ups against its free database of IPs, emails
 * and usernames seen spamming other forums. It does not judge posts - a
 * `content` check answers `unknown`. With an `apiKey`, members marked as
 * spammers are reported back. Set it as `spam.adapter` in
 * `vitnode.api.config.ts`. Server-only.
 *
 * StopForumSpam receives the IP address and email of each sign-up: say so in
 * your privacy policy.
 *
 * @example
 * ```ts
 * import { stopForumSpam } from "@vitnode/stopforumspam";
 *
 * export const vitNodeApiConfig = buildApiConfig({
 *   // ...
 *   spam: {
 *     adapter: stopForumSpam({ apiKey: process.env.STOPFORUMSPAM_API_KEY }),
 *   },
 * });
 * ```
 */
export const stopForumSpam = ({
  apiKey,
  checkUsername = false,
  minConfidence = 50,
}: StopForumSpamAdapterOptions = {}): SpamApiPlugin => ({
  name: "stopforumspam",
  check: async (input, { signal }) => {
    if (input.kind !== "sign_up") return { verdict: "unknown" };

    const query = new URLSearchParams({ json: "" });
    if (input.ip) query.set("ip", input.ip);
    if (input.email) query.set("email", input.email);
    if (checkUsername && input.name) query.set("username", input.name);
    if ([...query.keys()].length === 1) return { verdict: "unknown" };

    const response = await fetch(`${CHECK_API}?${query.toString()}`, {
      signal,
    });
    if (!response.ok) {
      throw new Error(`StopForumSpam answered ${response.status}.`);
    }
    const body = (await response.json()) as LookupResponse;
    if (body.success !== 1) {
      throw new Error(
        `StopForumSpam could not check: ${body.error ?? "unknown error"}`,
      );
    }

    const confidence = Math.max(
      ...[body.ip, body.email, checkUsername ? body.username : undefined].map(
        field => (field?.appears ? (field.confidence ?? 0) : 0),
      ),
    );

    return {
      score: confidence / 100,
      verdict: confidence >= minConfidence ? "spam" : "ham",
    };
  },
  report: async ({ email, ip, name, text, verdict }) => {
    // StopForumSpam only collects spammers, and only from key holders.
    if (verdict !== "spam" || !apiKey || !ip || !email || !name) return;

    const form = new URLSearchParams({
      api_key: apiKey,
      email,
      ip_addr: ip,
      username: name,
    });
    if (text) form.set("evidence", text.slice(0, 2000));

    const response = await fetch(REPORT_API, {
      body: form,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      method: "POST",
    });
    if (!response.ok) {
      throw new Error(`StopForumSpam answered ${response.status}.`);
    }
  },
});

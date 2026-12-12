import type { Context } from "hono";

import type {
  SpamApiPlugin,
  SpamCheckInput,
  SpamCheckResult,
} from "@/models/spam";

import { spamDetectedEvent } from "@/events/spam";

import { describeError } from "../../error-details";
import { SPAM_CHECK_TIMEOUT_MS } from "./const";
import { recordSpamServiceError } from "./settings";

/** The configured spam service, or `null`. Server-only. */
export const spamAdapterOf = (c: Context): null | SpamApiPlugin =>
  c.get("core")?.spam?.adapter ?? null;

class SpamCheckTimeout extends Error {
  constructor() {
    super(
      `The spam service did not answer within ${SPAM_CHECK_TIMEOUT_MS} ms.`,
    );
    this.name = "SpamCheckTimeout";
  }
}

/**
 * Asks the spam service about one input. A timeout or an error answers
 * `unknown` and is remembered for the AdminCP status - a service that is
 * down must not stop the forum. A `spam` verdict emits
 * `moderation.spam.detected`. Server-only.
 */
export const runSpamCheck = async (
  c: Context,
  input: SpamCheckInput,
  { userId }: { userId: null | number },
): Promise<SpamCheckResult & { service: string }> => {
  const adapter = spamAdapterOf(c);
  if (!adapter) return { service: "", verdict: "unknown" };

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      adapter.check(input, { signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new SpamCheckTimeout());
        }, SPAM_CHECK_TIMEOUT_MS);
      }),
    ]);
    if (result.verdict === "spam") {
      await c.get("events").emit(spamDetectedEvent, {
        kind: input.kind,
        service: adapter.name,
        userId,
        verdict: result.verdict,
      });
    }

    return { ...result, service: adapter.name };
  } catch (error) {
    await recordSpamServiceError(c, describeError(error));

    return { service: adapter.name, verdict: "unknown" };
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/** The request facts every check sends: client IP, user agent, language. */
export const spamRequestFacts = (
  c: Context,
): Pick<SpamCheckInput, "ip" | "locale" | "userAgent"> => ({
  ip: c.get("ipAddress") ?? "",
  locale: c.req.header("accept-language")?.split(",")[0]?.trim().slice(0, 35),
  userAgent: c.req.header("user-agent"),
});

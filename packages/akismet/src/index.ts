import type {
  SpamApiPlugin,
  SpamCheckInput,
  SpamCheckKind,
} from "@vitnode/api/models/spam";

const AKISMET_API = "https://rest.akismet.com/1.1";

/** Akismet's `comment_type` for each kind of check. */
const COMMENT_TYPES: Record<SpamCheckKind, string> = {
  content: "forum-post",
  profile: "signup",
  sign_up: "signup",
};

export interface AkismetAdapterOptions {
  /** Your Akismet API key. A missing key fails every check, which lets the write through. */
  apiKey: string | undefined;
  /** The front page of your site, e.g. `https://example.com`, as registered with Akismet. */
  site: string;
  /**
   * Marks every request as a test, so Akismet does not learn from it. For
   * development and staging. Defaults to `false`.
   */
  test?: boolean;
}

const formOf = (
  { apiKey, site, test }: AkismetAdapterOptions,
  input: SpamCheckInput,
): URLSearchParams => {
  const form = new URLSearchParams({
    api_key: apiKey ?? "",
    blog: site,
    comment_type: COMMENT_TYPES[input.kind],
    user_ip: input.ip,
  });
  const optional: [string, string | undefined][] = [
    ["blog_lang", input.locale],
    ["comment_author", input.name],
    ["comment_author_email", input.email],
    ["comment_content", input.text],
    ["permalink", input.url],
    ["user_agent", input.userAgent],
  ];
  for (const [key, value] of optional) {
    if (value) form.set(key, value);
  }
  if (test) form.set("is_test", "1");

  return form;
};

const post = async (
  path: string,
  form: URLSearchParams,
  signal?: AbortSignal,
): Promise<{ body: string; headers: Headers }> => {
  const response = await fetch(`${AKISMET_API}/${path}`, {
    body: form,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    method: "POST",
    signal,
  });
  const body = (await response.text()).trim();
  if (!response.ok) {
    throw new Error(
      `Akismet answered ${response.status}: ${body.slice(0, 200)}`,
    );
  }

  return { body, headers: response.headers };
};

/**
 * The Akismet spam service: checks sign-ups and posts, and learns from
 * moderators' decisions (`report` sends `submit-spam` / `submit-ham`). Set it
 * as `spam.adapter` in `vitnode.api.config.ts`. Server-only.
 *
 * Akismet receives the text, the author's name and email, and their IP
 * address: say so in your privacy policy.
 *
 * @example
 * ```ts
 * import { akismet } from "@vitnode/akismet";
 *
 * export const vitNodeApiConfig = buildApiConfig({
 *   // ...
 *   spam: {
 *     adapter: akismet({
 *       apiKey: process.env.AKISMET_API_KEY,
 *       site: "https://example.com",
 *     }),
 *   },
 * });
 * ```
 */
export const akismet = (options: AkismetAdapterOptions): SpamApiPlugin => ({
  name: "akismet",
  check: async (input, { signal }) => {
    if (!options.apiKey) throw new Error("Missing Akismet API key.");

    const { body, headers } = await post(
      "comment-check",
      formOf(options, input),
      signal,
    );
    if (body === "true") {
      // `discard` is Akismet's "blatant spam" - the most certain answer it gives.
      return {
        score: headers.get("x-akismet-pro-tip") === "discard" ? 1 : 0.75,
        verdict: "spam",
      };
    }
    if (body === "false") return { verdict: "ham" };

    throw new Error(
      `Akismet could not check: ${headers.get("x-akismet-debug-help") ?? body.slice(0, 200)}`,
    );
  },
  report: async ({ verdict, ...input }) => {
    if (!options.apiKey) throw new Error("Missing Akismet API key.");

    await post(
      verdict === "spam" ? "submit-spam" : "submit-ham",
      formOf(options, input),
    );
  },
});

export const NEWSLETTER_UNSUBSCRIBE_NAMESPACES = [
  "core.global",
  "core.newsletter",
] as const;

export interface NewsletterUnsubscribeSearch {
  token?: string;
}

export const normalizeNewsletterUnsubscribeSearch = (
  input: Record<string, unknown>,
): NewsletterUnsubscribeSearch => {
  const { token } = input;

  return typeof token === "string" && token !== "" && token.length <= 512
    ? { token }
    : {};
};

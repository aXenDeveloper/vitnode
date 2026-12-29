/** A site path or an explicit web address. Never accept protocol-relative paths, credentials or control characters. */
export const containerRedirectUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (!href || href.length > 2048 || /[\\\p{Cc}]/u.test(href)) return null;
  const local = href.startsWith("/");
  if (local ? href.startsWith("//") : !/^https?:\/\/[^/]/i.test(href))
    return null;
  try {
    const parsed = new URL(href, "https://local.invalid");
    if (parsed.username || parsed.password || parsed.pathname.startsWith("//"))
      return null;
    return local ? parsed.pathname + parsed.search + parsed.hash : parsed.href;
  } catch {
    return null;
  }
};

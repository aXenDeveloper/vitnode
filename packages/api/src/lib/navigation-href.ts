/**
 * Destinations of menu links, shared by the configured navigation
 * (`buildConfig`) and the one saved in AdminCP → System → Navigation.
 * Browser-safe and dependency-free, so the web app can validate its
 * configured menus without loading anything else.
 */

/** The longest href, as for the configured navigation. */
export const NAVIGATION_HREF_MAX_LENGTH = 2048;

/** Whether an href leaves the site: a scheme (`https:`) or `//`. */
export const isExternalNavigationHref = (href: string): boolean =>
  href.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(href);

// Control characters, and the backslash browsers read as a slash.
// oxlint-disable-next-line no-control-regex
const UNSAFE_CHARACTER = /[\u0000-\u001F\u007F\\]/;

/** `.` or `..` path segments, and encoded slashes, which routers read differently. */
const AMBIGUOUS_PATH = /(?:^|\/)\.{1,2}(?:\/|$)|%(?:2f|5c)/i;

const pathPartOf = (href: string): string => href.split(/[?#]/, 1)[0] ?? "";

/**
 * Whether `href` is a link the menus accept: a path on this site that starts
 * with one `/` (`/docs`, `/search?q=tips#top`) or an `https://` URL with a
 * host, at most {@link NAVIGATION_HREF_MAX_LENGTH} characters, without
 * spaces, control characters or backslashes. Paths with `.`/`..` segments or
 * encoded slashes are refused as ambiguous, and so are URLs with a user name
 * or password. Shared by the configured and the saved navigation.
 */
export const isValidNavigationHref = (href: string): boolean => {
  if (href.length === 0 || href.length > NAVIGATION_HREF_MAX_LENGTH) {
    return false;
  }
  if (href.trim() !== href || /\s/.test(href) || UNSAFE_CHARACTER.test(href)) {
    return false;
  }

  if (href.startsWith("/")) {
    return !href.startsWith("//") && !AMBIGUOUS_PATH.test(pathPartOf(href));
  }

  if (!/^https:\/\/[^/?#]+/i.test(href)) return false;
  try {
    const url = new URL(href);

    return (
      url.protocol === "https:" &&
      url.hostname !== "" &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
};

/** Why a typed destination is not accepted, or `null` when it is. */
export type NavigationHrefProblem = "empty" | "invalid" | "too_long";

/** The problem of a destination as typed (trimmed first), or `null`. */
export const navigationHrefProblem = (
  href: string,
): NavigationHrefProblem | null => {
  const value = href.trim();
  if (value === "") return "empty";
  if (value.length > NAVIGATION_HREF_MAX_LENGTH) return "too_long";

  return isValidNavigationHref(value) ? null : "invalid";
};

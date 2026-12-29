import type { CookieConsentStorageItem } from "@vitnode/api/lib/cookie-consent";

/** The value of a cookie this document can read, or `null`. Browser-only. */
export const readDocumentCookie = (name: string): null | string => {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return null;
      }
    }
  }

  return null;
};

/** Cookie names this document can see, for prefix (`name*`) matching. */
const documentCookieNames = (): string[] =>
  typeof document === "undefined"
    ? []
    : document.cookie
        .split(";")
        .map(part => part.split("=", 1)[0]?.trim() ?? "")
        .filter(Boolean);

/**
 * Every domain a cookie for this page may have been set on: host-only, the
 * host itself and each parent domain (`a.b.example.com`, `b.example.com`,
 * `example.com`). Public suffixes refuse the write, harmlessly.
 */
const candidateDomains = (
  hostname: string,
  explicit?: string,
): (string | undefined)[] => {
  const labels = hostname.split(".");
  const parents =
    /^\d+(?:\.\d+){3}$/.test(hostname) || labels.length < 2
      ? []
      : labels.slice(0, -1).map((_, index) => labels.slice(index).join("."));

  return [undefined, explicit, ...parents];
};

/**
 * Expires a cookie on every domain and path it may live on. `document.cookie`
 * cannot read a cookie's domain or path, so each candidate is written once
 * with `Max-Age=0`; a candidate that does not match changes nothing.
 * HttpOnly and third-party cookies are out of reach. Browser-only.
 */
export const expireDocumentCookie = (
  name: string,
  { domain, path }: { domain?: string; path?: string } = {},
): void => {
  if (typeof document === "undefined") return;
  const paths = [...new Set(["/", path ?? "/", window.location.pathname])];
  for (const candidate of candidateDomains(window.location.hostname, domain)) {
    for (const cookiePath of paths) {
      document.cookie = `${name}=; Max-Age=0; Path=${cookiePath}${candidate ? `; Domain=${candidate}` : ""}; SameSite=Lax`;
    }
  }
};

const matches = (pattern: string, name: string) =>
  pattern.endsWith("*")
    ? name.startsWith(pattern.slice(0, -1))
    : name === pattern;

const storageOf = (kind: "localStorage" | "sessionStorage"): null | Storage => {
  try {
    return window[kind];
  } catch {
    // Blocked storage (privacy modes, sandboxed frames).
    return null;
  }
};

/**
 * Removes the first-party storage an integration declared: cookies on every
 * candidate domain and path, local and session storage keys (prefixes with a
 * trailing `*`). Third-party items, IndexedDB and pixels are left to the
 * integration's own `stop`. Never throws. Browser-only.
 *
 * @returns the names it removed.
 */
export const clearDeclaredStorage = (
  items: readonly CookieConsentStorageItem[],
): string[] => {
  if (typeof window === "undefined") return [];
  const removed: string[] = [];
  for (const item of items) {
    if (item.party !== "first") continue;
    try {
      if (item.kind === "cookie") {
        for (const name of documentCookieNames().filter(name =>
          matches(item.name, name),
        )) {
          expireDocumentCookie(name, item);
          removed.push(name);
        }
      } else if (
        item.kind === "localStorage" ||
        item.kind === "sessionStorage"
      ) {
        const storage = storageOf(item.kind);
        if (!storage) continue;
        const keys: string[] = [];
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (key !== null && matches(item.name, key)) keys.push(key);
        }
        for (const key of keys) {
          storage.removeItem(key);
          removed.push(key);
        }
      }
    } catch {
      // Storage that throws stays as it is; nothing else depends on it.
    }
  }

  return removed;
};

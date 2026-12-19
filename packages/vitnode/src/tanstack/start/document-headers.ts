export const DOCUMENT_CACHE_CONTROL = "private, no-store";

/** Overrides by HTTP header name. A false value removes a default. */
export type DocumentSecurityHeaders = Record<string, false | string>;

/** The policy shared by server renders and prerendered pages. */
export interface DocumentSecurity {
  /** Public security headers, including optional Strict-Transport-Security. */
  headers?: DocumentSecurityHeaders;
  /** Require a per-response script nonce on SSR and script hashes on static pages. Disables shared HTML caching. */
  strictCsp?: boolean;
}

/** Baseline for documents, without a script policy or an HTTPS commitment. */
export const DOCUMENT_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "content-security-policy":
    "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
};

export const resolveDocumentSecurityHeaders = (
  overrides: DocumentSecurityHeaders = {},
): Record<string, string> => {
  const merged: DocumentSecurityHeaders = { ...DOCUMENT_SECURITY_HEADERS };
  for (const [name, value] of Object.entries(overrides)) {
    merged[name.toLowerCase()] = value;
  }

  return Object.fromEntries(
    Object.entries(merged).filter(
      (entry): entry is [string, string] => entry[1] !== false,
    ),
  );
};

const isRenderedDocument = (headers: Headers): boolean =>
  (headers.get("content-type") ?? "").toLowerCase().startsWith("text/html");

export const applyDocumentCacheControl = (response: Response): void => {
  if (!isRenderedDocument(response.headers)) return;

  response.headers.set("cache-control", DOCUMENT_CACHE_CONTROL);
};

/** Add missing defaults without replacing a route's own policy. */
export const applyDocumentSecurityHeaders = (
  response: Response,
  headers: Record<string, string> = DOCUMENT_SECURITY_HEADERS,
  nonce?: string,
): void => {
  if (!isRenderedDocument(response.headers)) return;

  for (const [name, value] of Object.entries(headers)) {
    if (response.headers.has(name)) continue;
    response.headers.set(name, value);
  }

  if (nonce) {
    // A second policy intersects with the route's own restrictions.
    response.headers.append(
      "content-security-policy",
      `script-src 'nonce-${nonce}' 'strict-dynamic'; object-src 'none'; base-uri 'none'`,
    );
    response.headers.set("cache-control", DOCUMENT_CACHE_CONTROL);
  }
};

export const applyRedirectCacheControl = (response: Response): void => {
  if (!response.headers.has("set-cookie")) return;

  response.headers.set("cache-control", DOCUMENT_CACHE_CONTROL);
};

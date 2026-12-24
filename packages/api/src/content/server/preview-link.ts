import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { ContentLocaleRouting } from "../public-url";
import type { AnyContentTypeDefinition } from "../types";

import { CONFIG } from "../../lib/config";
import {
  CONTENT_PREVIEW_QUERY_PARAM,
  CONTENT_PREVIEW_TOKEN_PLACEHOLDER,
} from "../const";
import { contentDeliveryPublicUrl } from "../delivery";
import { contentPreviewConfigProblems } from "./preview-config";
import { ensureContentPreviewSecret } from "./preview-secret";

export const contentPreviewSecret = async (c: Context): Promise<string> =>
  c.get("core")?.contentPreviewSecret ??
  (await ensureContentPreviewSecret(c.get("db")));

export const assertContentPreviewIsServable = (): void => {
  const problems = contentPreviewConfigProblems();
  if (problems.length === 0) return;

  throw new HTTPException(503, {
    message: `Preview is unavailable: ${problems.join(" ")}`,
  });
};

/**
 * Where a preview link points, as something a person can paste into a browser.
 * In order:
 *
 * 1. `editorial.preview.pathTemplate` - a page written to render previews.
 * 2. The record's own canonical page, carrying `?preview=<token>`, for a
 *   content type with `delivery`, so the reviewer sees the real layout.
 * 3. The generated JSON endpoint, when there is no page to link at.
 *
 * Absolute in every branch: 1 and 2 resolve against the web app's origin and 3
 * against the API's, which a split deployment keeps on different hosts.
 *
 * `split`/`join` rather than `String.replace`, so a `$` in the encoded token
 * cannot be read as a replacement pattern. `defineContentType` has proven the
 * template holds exactly one `{token}`.
 *
 * `locale` is a query parameter, which the public preview route and
 * `contentPreviewFetch` both read. It is omitted on the canonical page, whose
 * URL already carries the language.
 */
export const contentPreviewUrl = ({
  definition,
  locale,
  pluginId,
  routing,
  slug,
  token,
}: {
  definition: AnyContentTypeDefinition;
  /** The language the link previews, for a localized content type. */
  locale?: string;
  pluginId: string;
  routing: ContentLocaleRouting;
  /**
   * The record's public slug, which turns a preview into a link to its own
   * page. Absent or empty falls through to the JSON endpoint rather than
   * linking at a list page.
   */
  slug?: null | string;
  token: string;
}): string => {
  const template = definition.editorial.preview.pathTemplate;

  if (template) {
    const url = new URL(
      template
        .split(CONTENT_PREVIEW_TOKEN_PLACEHOLDER)
        .join(encodeURIComponent(token)),
      CONFIG.web,
    );
    if (locale !== undefined && locale !== "") {
      url.searchParams.set("locale", locale);
    }

    return url.toString();
  }

  const canonical =
    definition.delivery.enabled && slug !== undefined && slug !== null
      ? contentDeliveryPublicUrl({ definition, locale, routing, slug })
      : null;

  if (canonical !== null) {
    const url = new URL(canonical.pathname, canonical.origin ?? CONFIG.web);
    // `set` rather than string concatenation: the token is base64url plus a dot,
    // and letting `URLSearchParams` encode it is what keeps that true.
    url.searchParams.set(CONTENT_PREVIEW_QUERY_PARAM, token);

    return url.toString();
  }

  const url = new URL(
    `/api/${pluginId}/content/${definition.publicApi.path}/preview/${encodeURIComponent(token)}`,
    CONFIG.api,
  );

  if (locale !== undefined && locale !== "") {
    url.searchParams.set("locale", locale);
  }

  return url.toString();
};

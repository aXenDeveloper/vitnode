import type { VitNodeConfig } from "@/vitnode.config";

import type { VitNodeWebAppLink } from "./web-app";

import { currentSiteSettings } from "./current";
import { resolveSiteIconLinks, resolveSiteMetadata } from "./web-app";

/**
 * The root route's site-level `head`: the effective site name as the
 * fallback `<title>`, the site description, the favicon and touch icon links
 * and the `rel="manifest"` link - from the config, with the settings the root
 * loader read (see `loadSiteSettings`). A page's own title and description
 * replace these, since the deepest route's tag wins. Pass the rendered
 * `locale` to read a translated site name and description. Universal.
 *
 * @example
 * ```ts
 * head: ({ match }) => {
 *   const site = siteDocumentHead(vitNodeConfig, match.context.locale);
 *
 *   return { links: [...site.links], meta: [...site.meta] };
 * },
 * ```
 */
export const siteDocumentHead = (
  config: Pick<VitNodeConfig, "i18n" | "metadata" | "webApp">,
  locale?: string,
): {
  links: VitNodeWebAppLink[];
  meta: ({ content: string; name: string } | { title: string })[];
} => {
  const settings = currentSiteSettings();
  const metadata = resolveSiteMetadata(config.metadata, settings, {
    defaultLocale: config.i18n.defaultLocale,
    locale,
  });

  return {
    links: resolveSiteIconLinks(config.webApp, settings),
    meta: [
      { title: metadata.title },
      ...(metadata.description
        ? [{ content: metadata.description, name: "description" }]
        : []),
    ],
  };
};

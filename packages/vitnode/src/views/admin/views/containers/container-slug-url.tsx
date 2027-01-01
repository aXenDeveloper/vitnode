import type { AnyContentContainerDefinition } from "@vitnode/api/content/containers/types";
import type { ContentLocaleRouting } from "@vitnode/api/content/public-url";

import { contentLocalesMatch } from "@vitnode/api/content/locale";
import {
  contentPublicHref,
  contentPublicUrl,
  contentRoutingLocale,
} from "@vitnode/api/content/public-url";
import { CONFIG } from "@vitnode/api/lib/config";

import { InputGroupAddon } from "@/components/ui/input-group";
import { getIntlRuntime } from "@/tanstack/i18n/runtime";

import type { AdminContentContainer } from "./container-request";

/** Stands in for the slug, so the URL can be split around where it goes. */
const SLUG_MARK = "vitnode-slug-mark";

type DeliveryDefinition = Pick<
  AnyContentContainerDefinition,
  "delivery" | "localization"
>;

const withSlug = (path: string, slug: string): string =>
  path
    .split("/")
    .map(segment => (segment === ":slug" ? slug : segment))
    .join("/");

/** The language a public URL is built for: one the site serves, or the default. */
const publicLocaleOf = (
  definition: DeliveryDefinition,
  locale: string | undefined,
  routing: ContentLocaleRouting,
): string => {
  if (!definition.localization.enabled) return routing.defaultLocale;

  return locale !== undefined &&
    contentRoutingLocale(routing, locale) !== undefined
    ? locale
    : definition.localization.defaultLocale;
};

/** A container's slug in `locale`, falling back to its default slug. */
export const containerSlugIn = (
  record: Pick<AdminContentContainer, "slug" | "translations">,
  locale: string,
): string => {
  const translated = Object.entries(record.translations).find(([code]) =>
    contentLocalesMatch(code, locale),
  )?.[1].slug;

  // An empty translated slug means "not translated", like a missing one.
  return translated === undefined || translated === ""
    ? record.slug
    : translated;
};

/**
 * The public link of a container, or of the page listing the collection when
 * `slug` is left out. A path when the site shares the AdminCP's origin, an
 * absolute URL when the locale has its own domain. `null` without the
 * matching `delivery` path.
 */
export const containerPublicHref = ({
  definition,
  locale,
  routing,
  slug,
}: {
  definition: DeliveryDefinition;
  locale?: string;
  routing: ContentLocaleRouting;
  slug?: string;
}): null | string => {
  const { delivery } = definition;
  if (!delivery.enabled) return null;

  const internalPath =
    slug === undefined
      ? delivery.indexPath
      : withSlug(delivery.path, encodeURIComponent(slug));
  if (internalPath === "") return null;

  const url = contentPublicUrl({
    internalPath,
    locale: publicLocaleOf(definition, locale, routing),
    routing,
  });

  return url ? contentPublicHref(url) : null;
};

interface ContainerSlugUrlParts {
  /** `host[:port]` of the public site. */
  host: string;
  /** Everything after the host and before the slug, such as `/en/forum/`. */
  path: string;
  /** Whatever follows the slug, usually empty. */
  suffix: string;
}

/**
 * A container's public URL around its slug, for a preview beside the slug
 * input. The locale is placed by the install's i18n routing, so a prefixed,
 * domain-based or translated route reads as the real page would. `null` when
 * the collection has no `delivery.path` or the locale is unknown.
 */
const containerSlugUrlParts = ({
  definition,
  locale,
  origin,
  routing,
}: {
  definition: DeliveryDefinition;
  /** The language being edited; ignored for a collection that is not localized. */
  locale?: string;
  /** Used when the routing does not name the locale's own domain. */
  origin: string;
  routing: ContentLocaleRouting;
}): ContainerSlugUrlParts | null => {
  if (!definition.delivery.enabled) return null;

  const url = contentPublicUrl({
    internalPath: withSlug(definition.delivery.path, SLUG_MARK),
    locale: publicLocaleOf(definition, locale, routing),
    routing,
  });
  if (!url) return null;

  const resolved = new URL(url.pathname, url.origin ?? origin);
  const [path = "", suffix = ""] = resolved.pathname.split(SLUG_MARK);

  return { host: resolved.host, path, suffix };
};

/**
 * Input-group addons that show the public URL around a container slug: the
 * host and path before the input, and anything after the slug behind it.
 */
export const ContainerSlugUrlAddons = ({
  definition,
  locale,
  pathOnly = false,
}: {
  definition: AnyContentContainerDefinition;
  locale?: string;
  /** Leaves the host to the tooltip, for an input too narrow for both. */
  pathOnly?: boolean;
}) => {
  const parts = containerSlugUrlParts({
    definition,
    locale,
    origin: CONFIG.web.origin,
    routing: getIntlRuntime().localeRouting,
  });
  if (!parts) return null;

  return (
    <>
      <InputGroupAddon
        className="max-w-1/2 min-w-0 gap-0 pe-0 font-normal"
        title={`${parts.host}${parts.path}`}
      >
        {pathOnly ? null : <span className="truncate">{parts.host}</span>}
        <span className="shrink-0">{parts.path}</span>
      </InputGroupAddon>
      {parts.suffix === "" ? null : (
        <InputGroupAddon align="inline-end" className="ps-0 font-normal">
          {parts.suffix}
        </InputGroupAddon>
      )}
    </>
  );
};

import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { HiddenIcon } from "@/components/hidden-icon";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";

import type { SearchActivityKey } from "./registry";
import type { SearchResultAuthor, SearchResultItem } from "./types";

import { getSearchTypeRenderer, useSearchTypeLabel } from "./registry";
import { useSearchHighlight } from "./search-highlight";
import { SearchHighlightText } from "./search-highlight-text";

export interface SearchFeedLinkProps {
  children: React.ReactNode;
  className?: string;
  href: string;
}

export const Highlight = ({ text }: { text: string }) => (
  <SearchHighlightText pattern={useSearchHighlight()} text={text} />
);

/**
 * The schemes a search result may link to. An allowlist, because a document's
 * `url` is written by whichever plugin indexed it: `javascript:`, `data:` and
 * any other scheme are refused.
 */
const SAFE_EXTERNAL_SCHEMES: ReadonlySet<string> = new Set([
  "http:",
  "https:",
  "mailto:",
  "tel:",
]);

/**
 * Drops control characters and spaces, because they hide a scheme: browsers
 * follow both `java\nscript:` and `\u0000javascript:`. Printable ASCII is
 * returned as is.
 */
const withoutControlCharacters = (value: string): string =>
  /^[!-~]*$/.test(value)
    ? value
    : [...value].filter(char => (char.codePointAt(0) ?? 0) > 0x20).join("");

export type SearchFeedHrefKind = "external" | "internal" | "unsafe";

/**
 * What kind of destination an indexed `url` is.
 *
 * - `internal` - a path this app routes, for the router's `Link`.
 * - `external` - an allowlisted scheme, or a protocol-relative `//host/path`,
 *   for a bare `<a>`.
 * - `unsafe` - everything else: {@link ResultLink} renders the title as text.
 */
export const classifySearchFeedHref = (href: string): SearchFeedHrefKind => {
  const cleaned = withoutControlCharacters(href);

  // Protocol-relative. Checked before the scheme test, which would not match it.
  if (cleaned.startsWith("//")) return "external";
  // A path, absolute or relative - no scheme to vet.
  if (!/^[a-z][a-z\d+\-.]*:/i.test(cleaned)) return "internal";

  const scheme = cleaned.slice(0, cleaned.indexOf(":") + 1).toLowerCase();

  return SAFE_EXTERNAL_SCHEMES.has(scheme) ? "external" : "unsafe";
};

/** Routes internal results in-app and leaves unsafe destinations as plain text. */
export const ResultLink = ({
  children,
  className,
  href,
}: SearchFeedLinkProps) => {
  const kind = classifySearchFeedHref(href);

  if (kind === "unsafe") return <span className={className}>{children}</span>;

  if (kind === "external") {
    return (
      <a className={className} href={href}>
        {children}
      </a>
    );
  }

  return (
    <Link className={className} href={href} to={href}>
      {children}
    </Link>
  );
};

/**
 * Marks a result's title, so it travels to the heading of the page at `url`.
 * Only for text that is that page's own title, not an excerpt of a comment.
 */
export const resultTitlePart = (url: string) =>
  sharedItemPart(url.split(/[?#]/, 1)[0], "title");

/** Labels hidden results with their localized content type. */
export const ItemHiddenIcon = ({
  className,
  focusable,
  item,
}: {
  className?: string;
  focusable?: boolean;
  item: SearchResultItem;
}) => {
  const t = useTranslations("core.search");
  const typeLabel = useSearchTypeLabel();
  if (!item.isHidden) return null;

  return (
    <HiddenIcon
      className={className}
      focusable={focusable}
      label={t("hidden", {
        type: typeLabel(getSearchTypeRenderer(item.itemType, item.metadata)),
      })}
    />
  );
};

/** All result authors, including legacy single-author records. */
export const authorsOf = (item: SearchResultItem): SearchResultAuthor[] =>
  item.authors.length > 0 ? item.authors : item.author ? [item.author] : [];

const zodActivityContext = z.object({
  context: z.object({ title: z.string().min(1), url: z.string().nullable() }),
});

export interface SearchActivity {
  context: { title: string; url: null | string };
  key: SearchActivityKey;
}

/** Validates the parent context before a result links to a discussion. */
export const activityOf = (item: SearchResultItem): null | SearchActivity => {
  const { activityKey } = getSearchTypeRenderer(item.itemType, item.metadata);
  if (!activityKey) return null;

  const parsed = zodActivityContext.safeParse(item.metadata);

  return parsed.success
    ? { context: parsed.data.context, key: activityKey }
    : null;
};

export const ActivityLink = ({
  children,
  href,
}: {
  children: React.ReactNode;
  href: null | string;
}) =>
  href ? (
    <ResultLink
      className="text-foreground relative z-10 font-medium underline-offset-4 hover:underline"
      href={href}
    >
      {children}
    </ResultLink>
  ) : (
    <span className="text-foreground font-medium">{children}</span>
  );

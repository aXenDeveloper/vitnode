import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { HiddenIcon } from "@/components/hidden-icon";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";

import type { SearchActivityKey } from "./registry";
import type { SearchResultAuthor, SearchResultItem } from "./types";

import { getSearchTypeRenderer } from "./registry";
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
 * The schemes a search result is allowed to link to.
 *
 * An allowlist rather than a denylist, and that direction is the whole point. A
 * search document's `url` is written by whichever plugin indexed it, so this is
 * data, not code - and the previous rule ("anything with a scheme is external,
 * render it in an `<a href>`") happily passed `javascript:` and
 * `data:text/html,...` straight through. React 19 blocks `javascript:` at
 * render, but that is React's backstop, not this component's policy, and it
 * covers neither `data:` nor whatever the next scheme turns out to be.
 *
 * `mailto:` and `tel:` are here because a plugin indexing a contact record has
 * a real reason to emit them. Anything outside this set is refused.
 */
const SAFE_EXTERNAL_SCHEMES: ReadonlySet<string> = new Set([
  "http:",
  "https:",
  "mailto:",
  "tel:",
]);

/**
 * Control characters and spaces removed, because they hide a scheme:
 * `java\nscript:` and `\u0000javascript:` are both followed by a browser.
 *
 * Printable ASCII without spaces needs no copy. Otherwise filter code points: a character
 * class containing a literal NUL is what `no-control-regex` exists to catch,
 * and the intent - "drop anything at or below a space" - reads better this way.
 */
const withoutControlCharacters = (value: string): string =>
  /^[!-~]*$/.test(value)
    ? value
    : [...value].filter(char => (char.codePointAt(0) ?? 0) > 0x20).join("");

export type SearchFeedHrefKind = "external" | "internal" | "unsafe";

/**
 * What kind of destination an indexed `url` is.
 *
 * - `internal` - a path this app routes. The router's `Link` gets it.
 * - `external` - an allowlisted scheme, or a protocol-relative `//host/path`
 *   (kept because it is existing behaviour). A bare `<a>` gets it; no router
 *   would accept it anyway.
 * - `unsafe` - everything else. Nothing gets it: {@link ResultLink} renders the
 *   title as text. A result that cannot be linked to safely is still a result.
 *
 * Exported for the tests, which is the only way to state the policy directly
 * rather than through rendered markup.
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
  if (!item.isHidden) return null;

  return (
    <HiddenIcon
      className={className}
      focusable={focusable}
      label={t("hidden", {
        type: t(getSearchTypeRenderer(item.itemType, item.metadata).labelKey),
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

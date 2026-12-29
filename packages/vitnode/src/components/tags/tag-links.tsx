import type { ContentTagSummary } from "@vitnode/api/content";

import { HashIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { HrefLink } from "@/tanstack/link";

import { contentTagSearchHref } from "./tag-href";

/**
 * A record's tags as compact links, each to the search for that tag. A plain
 * link, so a click on a feed card's tag opens the search and not the card
 * (`useCardOpen` leaves links alone). Renders nothing for no tags. Needs the
 * `core.tags` route messages.
 *
 * @example
 * ```tsx
 * <ContentTagLinks tags={topic.tags} />
 * ```
 */
export const ContentTagLinks = ({
  className,
  size = "sm",
  tags,
}: {
  className?: string;
  /** `sm` on cards, `md` on a record's own page. */
  size?: "md" | "sm";
  tags: readonly ContentTagSummary[] | undefined;
}) => {
  const t = useTranslations("core.tags");
  if (!tags?.length) return null;

  return (
    <ul
      aria-label={t("list_label")}
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {tags.map(tag => (
        <li className="flex min-w-0" key={tag.id}>
          <HrefLink
            aria-label={t("open_tag", { label: tag.label })}
            className={cn(
              "bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground focus-visible:ring-ring/50 relative flex min-w-0 items-center gap-1 rounded-md font-medium underline-offset-4 transition-colors duration-150 outline-none hover:underline focus-visible:ring-3",
              size === "sm" ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-sm",
            )}
            href={contentTagSearchHref([tag.slug])}
          >
            <HashIcon
              aria-hidden="true"
              className={cn("shrink-0", size === "sm" ? "size-3" : "size-3.5")}
              weight="duotone"
            />
            <span className="min-w-0 truncate">{tag.label}</span>
          </HrefLink>
        </li>
      ))}
    </ul>
  );
};

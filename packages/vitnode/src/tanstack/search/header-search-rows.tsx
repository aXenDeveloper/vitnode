import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { NavigationIcon } from "@/lib/navigation";

import { DateFormat } from "@/components/date-format";
import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { getSearchTypeRenderer } from "@/views/search/registry";
import { searchSnippetAround } from "@/views/search/search-highlight";
import { SearchHighlightText } from "@/views/search/search-highlight-text";

import type { HeaderSearchItem } from "./header-search-model";
import type { SearchSourceItem } from "./sources";

const EXCERPT_LENGTH = 120;

export const IconThumbnail = ({ icon: Icon }: { icon: NavigationIcon }) => (
  <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md">
    <Icon aria-hidden className="size-4" weight="duotone" />
  </span>
);

export const SourceItemThumbnail = ({
  fallback: FallbackIcon,
  item,
}: {
  fallback: PhosphorIcon;
  item: SearchSourceItem;
}) => {
  if (!item.icon) return <IconThumbnail icon={FallbackIcon} />;

  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-md",
        !item.color && "bg-muted text-muted-foreground",
      )}
      style={
        item.color
          ? {
              backgroundColor: `color-mix(in oklab, ${item.color} 14%, transparent)`,
              color: item.color,
            }
          : undefined
      }
    >
      <DynamicIcon
        className="size-4"
        fallback={
          <FallbackIcon aria-hidden className="size-4" weight="duotone" />
        }
        name={item.icon}
      />
    </span>
  );
};

export const ItemThumbnail = ({ item }: { item: HeaderSearchItem }) => {
  if (item.image) {
    return (
      <img
        alt=""
        className="bg-muted size-10 shrink-0 rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        decoding="async"
        loading="lazy"
        src={item.image.url}
      />
    );
  }

  return <IconThumbnail icon={getSearchTypeRenderer(item.itemType).icon} />;
};

export const ItemRow = ({
  active,
  context,
  date,
  excerpt: fullExcerpt,
  optionProps,
  pattern,
  thumbnail,
  title,
}: {
  active: boolean;
  context?: null | string;
  date?: Date | string;
  excerpt?: null | string;
  optionProps: React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
  thumbnail: React.ReactNode;
  title: string;
}) => {
  const t = useTranslations("core.search");
  const excerpt = searchSnippetAround(
    fullExcerpt ?? "",
    pattern,
    EXCERPT_LENGTH,
  );

  return (
    <div
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2",
        active && "bg-accent text-accent-foreground",
      )}
      {...optionProps}
    >
      {thumbnail}
      <span className="flex min-h-10 min-w-0 flex-1 flex-col justify-center">
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-foreground max-w-full min-w-0 truncate font-medium">
            <SearchHighlightText pattern={pattern} text={title} />
          </span>
          {context && context !== title && (
            <span className="text-muted-foreground max-w-full min-w-0 truncate text-xs">
              {t("dialog.in_context", { context })}
            </span>
          )}
          {date && (
            <span className="text-muted-foreground ms-auto shrink-0 text-xs">
              <DateFormat date={date} />
            </span>
          )}
        </span>
        {excerpt && (
          <span
            aria-hidden={!active}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-150 ease-out motion-reduce:transition-none",
              active
                ? "grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0",
            )}
          >
            <span className="min-h-0 overflow-hidden">
              <span className="text-muted-foreground line-clamp-2 pt-0.5 text-sm leading-relaxed">
                <SearchHighlightText pattern={pattern} text={excerpt} />
              </span>
            </span>
          </span>
        )}
      </span>
    </div>
  );
};

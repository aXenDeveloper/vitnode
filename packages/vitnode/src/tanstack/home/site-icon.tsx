import { isSingleEmoji } from "@vitnode/api/lib/emoji-icon";
import { cn } from "cn";

import { EmojiIcon } from "@/components/ui/emoji-icon";

/** A Phosphor icon by its name, or an emoji. Decorative. */
export const SiteIcon = ({
  className,
  name,
}: {
  className?: string;
  name: string;
}) => (
  <EmojiIcon
    className={className}
    value={{ type: isSingleEmoji(name) ? "emoji" : "icon", value: name }}
  />
);

/**
 * The site's logo: its name, after its icon when it has one.
 *
 * @example
 * ```tsx
 * export const Logo = () => <SiteMark icon="bread">Golden Crumb</SiteMark>;
 * ```
 */
export const SiteMark = ({
  children,
  className,
  icon,
}: {
  children: React.ReactNode;
  className?: string;
  /** A Phosphor icon name, or an emoji. */
  icon?: string;
}) => (
  <span
    className={cn(
      "text-foreground flex max-w-52 items-center gap-2 text-lg font-semibold tracking-tight sm:max-w-72",
      className,
    )}
  >
    {icon === undefined ? null : (
      <span className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
        <SiteIcon className="size-5 text-lg" name={icon} />
      </span>
    )}
    {/* A long name takes two smaller lines on a phone rather than an ellipsis. */}
    <span className="line-clamp-2 leading-tight text-balance max-sm:text-base">
      {children}
    </span>
  </span>
);

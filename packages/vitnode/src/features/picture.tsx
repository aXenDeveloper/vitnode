import { ImageIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import type { NavigationIcon } from "@/lib/navigation";

import { SiteIcon } from "@/tanstack/home/site-icon";

/** Whether the value of an `image()` column is a file, and not an icon or emoji. */
export const isPictureUrl = (value: null | string | undefined): boolean =>
  typeof value === "string" && /^(?:\/|https?:)/.test(value);

/**
 * The value of an `image()` column: the photo, or a calm panel with the icon
 * it names, or with `fallback` when there is none. 4:3 unless `className` says
 * otherwise.
 */
export const Picture = ({
  alt,
  className,
  fallback: Fallback = ImageIcon,
  isSmall = false,
  priority = false,
  value,
}: {
  /** Describes the photo; an icon is decorative. */
  alt: string;
  className?: string;
  fallback?: NavigationIcon;
  /** A thumbnail, with an icon to match. */
  isSmall?: boolean;
  /** The picture the page is about: loads first. */
  priority?: boolean;
  value: null | string | undefined;
}) => {
  const [broken, setBroken] = React.useState<null | string>(null);
  const frame = cn(
    "aspect-4/3 w-full overflow-hidden",
    isSmall ? "rounded-md" : "rounded-lg",
    className,
  );
  const icon = cn(
    "text-primary/70",
    isSmall ? "size-7 text-2xl" : "size-16 text-6xl",
  );

  if (value && isPictureUrl(value) && broken !== value) {
    return (
      <img
        alt={alt}
        className={cn("bg-muted object-cover", frame)}
        decoding="async"
        fetchPriority={priority ? "high" : undefined}
        loading={priority ? "eager" : "lazy"}
        onError={() => setBroken(value)}
        src={value}
      />
    );
  }

  return (
    <div
      aria-hidden
      className={cn("bg-primary/8 grid place-items-center", frame)}
      data-slot="picture-art"
    >
      {value && !isPictureUrl(value) ? (
        <SiteIcon className={icon} name={value} />
      ) : (
        <Fallback className={icon} weight="duotone" />
      )}
    </div>
  );
};

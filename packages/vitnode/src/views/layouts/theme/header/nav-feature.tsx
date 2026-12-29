import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { DynamicIcon } from "@/components/ui/dynamic-icon";

import type { HeaderNavChildItem, HeaderNavIcon } from "./header-nav";

// The active item's icon takes the primary color; the label does not.
export const NavIcon = ({
  className: classNameProp,
  icon: Icon,
  isActive,
}: {
  className?: string;
  icon: HeaderNavIcon | undefined;
  isActive?: boolean;
}) => {
  const className = cn(classNameProp, isActive && "text-primary");

  return typeof Icon === "string" ? (
    <DynamicIcon className={className} name={Icon} />
  ) : Icon ? (
    <Icon aria-hidden className={className} weight="duotone" />
  ) : null;
};

/** The same card is shown in the menu and beside its image field in AdminCP. */
export const NavigationFeature = ({
  item,
  onImageError,
}: {
  item: HeaderNavChildItem;
  onImageError?: () => void;
}) => {
  const image =
    item.presentation?.type === "featured"
      ? item.presentation.image
      : undefined;
  const [failed, setFailed] = React.useState<string>();
  const showImage = image && failed !== image;

  return (
    <span
      className={cn(
        "isolate grid min-h-44 w-full min-w-0 flex-1 overflow-hidden rounded-lg text-start text-sm wrap-anywhere *:col-start-1 *:row-start-1",
        showImage ? "bg-black text-white" : "bg-muted text-foreground",
      )}
    >
      {showImage ? (
        <img
          alt=""
          className="ease-fluid size-full min-h-0 object-cover [contain:size] motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover/feature:scale-105"
          loading="lazy"
          onError={() => {
            setFailed(image);
            onImageError?.();
          }}
          referrerPolicy="no-referrer"
          src={image}
        />
      ) : null}
      <span
        className={cn(
          "relative flex min-w-0 flex-col gap-1 p-5",
          showImage &&
            "bg-linear-to-b from-black/90 via-black/65 via-[calc(100%-5rem)] to-black/5 pb-20",
        )}
      >
        <span className="flex items-start justify-between gap-2 font-semibold text-balance">
          {item.label}
          <ArrowUpRightIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        </span>
        {item.description ? (
          <span
            className={cn(
              "leading-relaxed text-pretty",
              showImage ? "text-white/95" : "text-muted-foreground",
            )}
          >
            {item.description}
          </span>
        ) : null}
        {showImage ? null : (
          <NavIcon
            className="text-muted-foreground mt-auto size-10"
            icon={item.icon}
          />
        )}
      </span>
    </span>
  );
};

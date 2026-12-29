import type { PhosphorIconWeight } from "@vitnode/api/lib/emoji-icon";

import { cn } from "cn";
import React from "react";

import {
  loadPhosphorIcon,
  PhosphorIconCollectorContext,
  readPhosphorIcon,
  subscribePhosphorIcons,
} from "./icon-registry";
import { renderIcon } from "./phosphor";

/** Props of {@link DynamicIcon}. */
export interface DynamicIconProps {
  className?: string;
  /** The Phosphor icon name in kebab case, e.g. `"newspaper"`. */
  name: string;
  size?: number | string;
  /** `duotone` (default) or `regular`, the outline without the fill. */
  weight?: PhosphorIconWeight;
}

/**
 * A Phosphor icon chosen by name at runtime, loaded on demand. Shows `fallback`
 * (a blank, hidden placeholder by default) while it loads and `missing`
 * (nothing by default) for an unknown name.
 */
export const DynamicIcon = ({
  className,
  fallback,
  missing = null,
  name,
  weight,
  ...props
}: DynamicIconProps & {
  fallback?: React.ReactNode;
  missing?: React.ReactNode;
}) => {
  const collector = React.use(PhosphorIconCollectorContext);
  const icon = React.useSyncExternalStore(
    subscribePhosphorIcons,
    () => readPhosphorIcon(name),
    () => (collector ? readPhosphorIcon(name) : undefined),
  );

  React.useEffect(() => {
    if (icon === undefined) void loadPhosphorIcon(name);
  }, [icon, name]);

  if (icon === undefined) {
    return (
      <>
        {fallback ?? (
          <span aria-hidden className={cn("inline-block size-4", className)} />
        )}
      </>
    );
  }

  collector?.collect(name, icon);

  if (icon === null) return <>{missing}</>;

  return renderIcon(icon, { className, ...props }, weight);
};

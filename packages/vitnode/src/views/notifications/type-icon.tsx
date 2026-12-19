import { BellIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { ItemMedia } from "@/components/ui/item";

/**
 * A notification type's icon in the muted item tile: the type's Phosphor `icon`,
 * or a bell when it sets none or the name is unknown. Decorative - the type's
 * label next to it names it.
 */
export const NotificationTypeIcon = ({
  className,
  icon,
}: {
  className?: string;
  icon: null | string;
}) => (
  <ItemMedia aria-hidden className={cn("size-8", className)} variant="tile">
    {icon ? (
      <DynamicIcon
        className="size-4"
        missing={<BellIcon aria-hidden className="size-4" weight="duotone" />}
        name={icon}
      />
    ) : (
      <BellIcon aria-hidden className="size-4" weight="duotone" />
    )}
  </ItemMedia>
);

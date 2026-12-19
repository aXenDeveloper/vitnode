import { SparkleIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { DynamicIcon } from "@/components/ui/dynamic-icon";

export const AiActionIcon = ({
  enabled,
  icon,
}: {
  enabled: boolean;
  icon: null | string;
}) => (
  <span
    aria-hidden
    className={cn(
      "flex size-9 shrink-0 items-center justify-center rounded-md transition-colors",
      enabled ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
    )}
  >
    {icon ? (
      <DynamicIcon
        className="size-4"
        fallback={
          <SparkleIcon aria-hidden className="size-4" weight="duotone" />
        }
        name={icon}
      />
    ) : (
      <SparkleIcon aria-hidden className="size-4" weight="duotone" />
    )}
  </span>
);

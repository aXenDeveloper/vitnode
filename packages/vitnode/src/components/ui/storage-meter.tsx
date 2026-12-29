import { HardDrivesIcon } from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";

import { SlidingNumber } from "./sliding-number";

export interface StorageMeterProps {
  className?: string;
  /** Use inside a panel that already shows the same heading. */
  hideLabel?: boolean;
  label: string;
  /** Omit for an account without a known quota. */
  limitBytes?: null | number;
  usedBytes: number;
}

/** Account storage. Only the fill is capped when a quota is lowered. */
export const StorageMeter = ({
  className,
  hideLabel,
  label,
  limitBytes,
  usedBytes,
}: StorageMeterProps) => {
  const used = Number.isFinite(usedBytes) ? Math.max(0, usedBytes) : 0;
  const limit =
    typeof limitBytes === "number" &&
    Number.isFinite(limitBytes) &&
    limitBytes > 0
      ? limitBytes
      : null;
  const usage = limit
    ? `${formatBytes(used)} / ${formatBytes(limit)}`
    : formatBytes(used);

  return (
    <div
      className={cn("flex min-w-0 flex-col gap-2 text-sm", className)}
      data-slot="storage-meter"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span
          className={cn(
            "inline-flex items-center gap-2 font-medium",
            hideLabel && "sr-only",
          )}
        >
          {!hideLabel && (
            <HardDrivesIcon aria-hidden className="size-4" weight="duotone" />
          )}
          {label}
        </span>
        <span
          className="text-muted-foreground flex flex-wrap items-center gap-x-2 tabular-nums"
          aria-hidden={limit ? true : undefined}
        >
          <bdi>{usage}</bdi>
          {limit && (
            <span
              className={cn(
                "text-foreground font-medium",
                used >= limit && "text-destructive",
              )}
            >
              <SlidingNumber value={Math.floor((used * 100) / limit)} />%
            </span>
          )}
        </span>
      </div>
      {limit && (
        <div
          aria-label={label}
          aria-valuemax={limit}
          aria-valuemin={0}
          aria-valuenow={Math.min(used, limit)}
          aria-valuetext={usage}
          className="bg-foreground/10 h-2 overflow-hidden rounded-sm [mask-image:repeating-linear-gradient(to_right,black_0,black_10px,transparent_10px,transparent_12px)]"
          role="meter"
        >
          <div
            className={cn(
              "bg-primary ease-fluid h-full origin-left transition-[transform,background-color] duration-200 motion-reduce:transition-none rtl:origin-right",
              used >= limit && "bg-destructive",
            )}
            style={{ transform: `scaleX(${Math.min(1, used / limit)})` }}
          />
        </div>
      )}
    </div>
  );
};

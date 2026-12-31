import type { UserPresence } from "@vitnode/api/lib/user-presence";

import { cn } from "cn";
import { useFormatter, useNow, useTranslations } from "use-intl";

/** `(1 - cos 45°) / 2` as a percentage: where the 45° diagonal meets a circular avatar edge. */
const CIRCLE_EDGE_PERCENT_AT_45_DEG = ((1 - Math.SQRT1_2) / 2) * 100;

/** Presence status dot anchored at 45° on an avatar's circular rim. */
export const AvatarPresenceDot = ({
  className,
  dotSize = 14,
  presence,
  ringClassName = "ring-background",
}: {
  className?: string;
  dotSize?: number;
  presence: undefined | UserPresence;
  ringClassName?: string;
}) => {
  const t = useTranslations("core.global.presence");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  let label: null | string = null;
  if (presence?.status === "online") {
    label = t("online_now");
  } else if (presence?.status === "offline") {
    label = presence.lastSeenAt
      ? t("last_seen", {
          time: format.relativeTime(new Date(presence.lastSeenAt), now),
        })
      : t("offline");
  }

  if (!label) return null;

  const isOnline = presence?.status === "online";
  const inset = `calc(${CIRCLE_EDGE_PERCENT_AT_45_DEG.toFixed(2)}% - ${dotSize / 2}px)`;

  return (
    <span
      aria-label={label}
      className={cn(
        "absolute inline-flex items-center justify-center rounded-full ring-2",
        ringClassName,
        isOnline ? "bg-success" : "bg-muted-foreground",
        className,
      )}
      role="img"
      style={{
        bottom: inset,
        height: dotSize,
        insetInlineEnd: inset,
        width: dotSize,
      }}
      title={label}
    >
      {isOnline ? (
        <span
          aria-hidden="true"
          className="bg-success/50 absolute inset-0 animate-ping rounded-full motion-reduce:hidden"
        />
      ) : null}
    </span>
  );
};

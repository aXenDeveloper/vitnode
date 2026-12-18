import { UsersIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { formatShortNumber } from "@/components/ui/short-number";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { countFormatter } from "@/components/ui/sliding-number-utils";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { CONTENT_FOLLOW_NAMESPACES } from "@/tanstack/follow/follow-button";
import {
  MEMBER_FOLLOW_MESSAGES,
  memberFollowConfig,
  memberFollowingListConfig,
} from "@/tanstack/follow/member";
import { RouteMessages } from "@/tanstack/i18n/route-messages";

import { ProfileStat } from "./profile-content";

const FollowersDialog = React.lazy(
  async () => await import("@/tanstack/follow/followers-dialog"),
);

type FollowList = "followers" | "following";

/**
 * The follower and following counts. `variant="stat"` (default) renders two
 * {@link ProfileStat} cells for the profile card's stats row (render inside a
 * `<dl>`); `"meta"` renders `<li>` items for an inline meta line. Each count
 * opens its list in a dialog when the viewer may read it (`canOpen`);
 * otherwise it is plain text. The dialog's code and data load on first open.
 */
export const ProfileFollowStats = ({
  canOpen,
  followersCount,
  followingCount,
  userId,
  variant = "stat",
  viewerId,
}: {
  /** The member shows their lists, or the viewer is them or staff. */
  canOpen: boolean;
  followersCount: number;
  followingCount: number;
  userId: number;
  variant?: "meta" | "stat";
  viewerId: null | number;
}) => {
  const t = useTranslations("core.profile.follows");
  const tStats = useTranslations("core.profile.stats");
  const locale = useLocale();
  const [open, setOpen] = React.useState<FollowList | null>(null);
  // Mounted on first open and kept, so the dialog still animates out.
  const [mounted, setMounted] = React.useState<FollowList | null>(null);

  const stat = (list: FollowList, count: number) => {
    const label = tStats(list, { count });
    const value = (
      <SlidingNumber formatter={countFormatter(locale, false)} value={count} />
    );
    if (!canOpen) return <ProfileStat label={label}>{value}</ProfileStat>;

    return (
      <ProfileStat
        label={
          <button
            aria-label={
              list === "followers"
                ? t("followers_label", { count })
                : t("following_label", { count })
            }
            className="hover:text-foreground focus-visible:ring-ring/50 rounded-sm underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:ring-3"
            onClick={() => {
              setMounted(list);
              setOpen(list);
            }}
            type="button"
          >
            {label}
          </button>
        }
      >
        {value}
      </ProfileStat>
    );
  };

  const item = (list: FollowList, count: number) => {
    const text =
      list === "followers"
        ? t("followers", { count })
        : t("following", { count: formatShortNumber(count, { locale }).short });
    if (!canOpen) {
      return (
        <li className="flex min-w-0 items-center gap-2 tabular-nums">
          <UsersIcon
            aria-hidden="true"
            className="size-4 shrink-0"
            weight="duotone"
          />
          {text}
        </li>
      );
    }
    const label =
      list === "followers"
        ? t("followers_label", { count })
        : t("following_label", { count });

    return (
      <li className="flex min-w-0 items-center">
        <TooltipWithContent text={label}>
          <button
            aria-label={label}
            className="hover:text-foreground flex items-center gap-2 tabular-nums underline-offset-4 hover:underline"
            onClick={() => {
              setMounted(list);
              setOpen(list);
            }}
            type="button"
          >
            <UsersIcon
              aria-hidden="true"
              className="size-4 shrink-0"
              weight="duotone"
            />
            {text}
          </button>
        </TooltipWithContent>
      </li>
    );
  };

  return (
    <>
      {variant === "stat" ? (
        <>
          {stat("followers", followersCount)}
          {stat("following", followingCount)}
        </>
      ) : (
        <>
          {item("followers", followersCount)}
          {item("following", followingCount)}
        </>
      )}
      {mounted ? (
        <React.Suspense fallback={null}>
          <RouteMessages namespaces={CONTENT_FOLLOW_NAMESPACES}>
            <FollowersDialog
              config={
                mounted === "followers"
                  ? memberFollowConfig(userId)
                  : memberFollowingListConfig(userId)
              }
              followerCount={
                mounted === "followers" ? followersCount : followingCount
              }
              list={mounted}
              messages={MEMBER_FOLLOW_MESSAGES}
              onOpenChange={next => {
                setOpen(next ? mounted : null);
              }}
              open={open === mounted}
              // Guests read public lists too; their cache entry is user 0.
              userId={viewerId ?? 0}
            />
          </RouteMessages>
        </React.Suspense>
      ) : null}
    </>
  );
};

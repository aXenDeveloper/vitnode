import { UsersIcon } from "lucide-react";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { formatShortNumber } from "@/components/ui/short-number";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { CONTENT_FOLLOW_NAMESPACES } from "@/tanstack/follow/follow-button";
import {
  MEMBER_FOLLOW_MESSAGES,
  memberFollowConfig,
  memberFollowingListConfig,
} from "@/tanstack/follow/member";
import { RouteMessages } from "@/tanstack/i18n/route-messages";

const FollowersDialog = React.lazy(
  async () => await import("@/tanstack/follow/followers-dialog"),
);

type FollowList = "followers" | "following";

/**
 * The follower and following counts on a profile's meta line. Each opens its
 * list in a dialog when the viewer may read it (`canOpen`); otherwise it is
 * plain text. The dialog's code and data load on first open.
 */
export const ProfileFollowStats = ({
  canOpen,
  followersCount,
  followingCount,
  userId,
  viewerId,
}: {
  /** The member shows their lists, or the viewer is them or staff. */
  canOpen: boolean;
  followersCount: number;
  followingCount: number;
  userId: number;
  viewerId: null | number;
}) => {
  const t = useTranslations("core.profile.follows");
  const locale = useLocale();
  const [open, setOpen] = React.useState<FollowList | null>(null);
  // Mounted on first open and kept, so the dialog still animates out.
  const [mounted, setMounted] = React.useState<FollowList | null>(null);

  const item = (list: FollowList, count: number) => {
    const short = formatShortNumber(count, { locale }).short;
    const text =
      list === "followers"
        ? t("followers", { count })
        : t("following", { count: short });
    if (!canOpen) {
      return (
        <li className="flex min-w-0 items-center gap-2 tabular-nums">
          <UsersIcon aria-hidden="true" className="size-4 shrink-0" />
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
            <UsersIcon aria-hidden="true" className="size-4 shrink-0" />
            {text}
          </button>
        </TooltipWithContent>
      </li>
    );
  };

  return (
    <>
      {item("followers", followersCount)}
      {item("following", followingCount)}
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

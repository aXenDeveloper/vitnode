import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  ArrowClockwiseIcon,
  CaretRightIcon,
  IdentificationCardIcon,
  ShieldCheckIcon,
  UserIcon,
  UserMinusIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { useSessionQuery } from "@/tanstack/auth/session-query";
import { MemberFollowButton } from "@/tanstack/follow/member";
import { RouteMessages } from "@/tanstack/i18n/route-messages";
import { ModcpRequestError } from "@/views/moderation/modcp/modcp-query";
import {
  memberStandingQueryOptions,
  type ModcpMemberStanding,
} from "@/views/moderation/warnings/warnings-api";
import { userPresenceQueryOptions } from "@/views/presence/presence-query";
import { userCoverStyle } from "@/views/profile/images/cover-style";
import { ProfileActivityStats } from "@/views/profile/profile-content-stat";
import {
  isProfileNotFound,
  type UserProfile,
  userProfileQueryOptions,
} from "@/views/profile/profile-query";
import { ProfileStats } from "@/views/profile/profile-stats";

import { Avatar } from "./avatar";
import { RoleFormat } from "./role-format";
import { Button, buttonVariants } from "./ui/button";
import { DrawerTitle } from "./ui/drawer-title";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./ui/empty";
import { FEEDBACK_TONE_TEXT } from "./ui/feedback-tone";
import { Skeleton } from "./ui/skeleton";
import { UserCoverImage } from "./user-cover-image";
import { UserPresenceStatus } from "./user-presence-status";
import { UserPreviewSkeleton } from "./user-preview-skeleton";
import { userProfileHref } from "./user-profile-href";

const USER_PREVIEW_NAMESPACES = ["core.global", "core.profile"] as const;
const CIRCLE_EDGE_INSET_AT_45_DEG = (1 - Math.SQRT1_2) / 2;

/** Where the preview renders: a hover card, or a bottom sheet on touch screens. */
export type UserPreviewSurface = "card" | "sheet";

const PresenceAvatar = ({
  compact,
  presence,
  user,
}: {
  compact: boolean;
  presence: undefined | UserPresence;
  user: UserProfile;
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
  const size = compact ? 56 : 72;
  const offset = Math.round(
    size * CIRCLE_EDGE_INSET_AT_45_DEG - (compact ? 5 : 6),
  );

  return (
    <span className="relative inline-flex size-fit shrink-0">
      <Avatar
        alt=""
        className={cn(
          "ring-popover",
          compact ? "size-14 ring-3" : "size-18 ring-4",
        )}
        size={size}
        user={user}
      />
      {label ? (
        <span
          aria-label={label}
          className={cn(
            "ring-popover absolute rounded-full ring-2",
            compact ? "size-2.5" : "size-3",
            presence?.status === "online"
              ? "bg-success"
              : "bg-muted-foreground",
          )}
          role="img"
          style={{ bottom: offset, right: offset }}
          title={label}
        />
      ) : null}
    </span>
  );
};

/** Online now / Last seen ..., as a line under the role; holds its line while it loads. */
const PresenceLine = ({
  isPending,
  presence,
}: {
  isPending: boolean;
  presence: undefined | UserPresence;
}) => {
  if (isPending) return <Skeleton className="h-5 w-28" />;
  if (!presence) return null;

  return <UserPresenceStatus presence={presence} variant="full" />;
};

const WarningsSummary = ({
  compact,
  standing: { activePoints, hiddenWarnings, warnings },
  userId,
}: {
  compact: boolean;
  standing: ModcpMemberStanding;
  userId: number;
}) => {
  const t = useTranslations("core.profile.preview.warnings");
  const active = warnings.filter(warning => warning.status === "active").length;
  const total = warnings.length + hiddenWarnings;
  const flagged = activePoints > 0;

  return (
    <section aria-label={t("label")}>
      <div
        className={cn(
          "flex items-center rounded-lg",
          compact ? "gap-2 px-2.5 py-2 [&>svg]:size-4" : "gap-3 px-3 py-2.5",
          flagged ? "bg-warn/10 dark:bg-warn/15" : "bg-muted/60",
        )}
      >
        {flagged ? (
          <WarningIcon
            aria-hidden="true"
            className={cn("size-5 shrink-0", FEEDBACK_TONE_TEXT.warning)}
            weight="duotone"
          />
        ) : (
          <ShieldCheckIcon
            aria-hidden="true"
            className="text-muted-foreground size-5 shrink-0"
            weight="duotone"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-foreground text-sm font-medium">
            {flagged ? t("points", { count: activePoints }) : t("none")}
          </p>
          {total > 0 || !compact ? (
            <p className="text-muted-foreground text-sm">
              {total === 0 ? t("clean") : t("summary", { active, total })}
            </p>
          ) : null}
        </div>
        {total > 0 ? (
          <Link
            className="text-foreground focus-visible:ring-ring/50 inline-flex shrink-0 items-center gap-0.5 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            to={`/modcp/warnings?user=${userId}`}
          >
            {t("review")}
            <CaretRightIcon aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </div>
    </section>
  );
};

const ModeratorWarnings = ({
  compact,
  userId,
}: {
  compact: boolean;
  userId: number;
}) => {
  const t = useTranslations("core.profile.preview.warnings");
  const tPreview = useTranslations("core.profile.preview");
  const query = useQuery(memberStandingQueryOptions(userId));

  if (query.isPending) {
    return <Skeleton className={cn("rounded-lg", compact ? "h-9" : "h-15")} />;
  }

  if (query.isError) {
    if (
      query.error instanceof ModcpRequestError &&
      query.error.status === 403
    ) {
      return null;
    }

    return (
      <div
        className="text-muted-foreground flex items-center justify-between gap-3 text-sm"
        role="alert"
      >
        <span>{t("load_error")}</span>
        <Button
          isLoading={query.isFetching}
          onClick={() => void query.refetch()}
          size="xs"
          variant="ghost"
        >
          <ArrowClockwiseIcon aria-hidden="true" />
          {tPreview("retry")}
        </Button>
      </div>
    );
  }

  return (
    <WarningsSummary compact={compact} standing={query.data} userId={userId} />
  );
};

/** The avatar rises halfway into the cover; Follow sits at the row's end, a little under the cover's edge. */
const PreviewAvatarRow = ({
  canFollow,
  compact,
  presence,
  user,
}: {
  canFollow: boolean;
  compact: boolean;
  presence: undefined | UserPresence;
  user: UserProfile;
}) => (
  <div
    className={cn(
      "flex items-start justify-between gap-3",
      compact ? "-mt-7" : "-mt-9",
    )}
  >
    <PresenceAvatar compact={compact} presence={presence} user={user} />
    {canFollow ? (
      <div className={compact ? "pt-9" : "pt-12"}>
        <MemberFollowButton
          hideCount
          size={compact ? "sm" : "default"}
          userId={user.id}
        />
      </div>
    ) : null}
  </div>
);

/** The name, handle, role and presence under the avatar. */
const PreviewIdentity = ({
  compact,
  isPresencePending,
  presence,
  user,
}: {
  compact: boolean;
  isPresencePending: boolean;
  presence: undefined | UserPresence;
  user: UserProfile;
}) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <div className="flex min-w-0 items-baseline gap-1.5">
      <Link
        className={cn(
          "text-foreground focus-visible:ring-ring/50 truncate rounded-sm font-semibold tracking-tight underline-offset-4 outline-none hover:underline focus-visible:ring-3",
          compact ? "text-base" : "text-lg",
        )}
        to={userProfileHref(user.nameCode)}
      >
        {user.name}
      </Link>
      {compact ? (
        <span className="text-muted-foreground max-w-2/5 truncate text-xs">
          @{user.nameCode}
        </span>
      ) : null}
    </div>
    <div
      className={cn(
        "text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2",
        compact ? "text-xs [&_[data-status]]:text-xs" : "text-sm",
      )}
    >
      {!compact ? (
        <>
          <span className="truncate">@{user.nameCode}</span>
          <span aria-hidden>·</span>
        </>
      ) : null}
      <RoleFormat role={user.role} />
      <div
        className={cn(
          "flex items-center empty:hidden",
          !compact && "mt-0.5 w-full",
        )}
      >
        <PresenceLine isPending={isPresencePending} presence={presence} />
      </div>
    </div>
  </div>
);

const PreviewProfile = ({
  compact,
  fadeIn,
  user,
}: {
  compact: boolean;
  fadeIn: boolean;
  user: UserProfile;
}) => {
  const t = useTranslations("core.profile.preview");
  const { data: session, isPending: isSessionPending } = useSessionQuery();
  const { data: presence, isPending: isPresencePending } = useQuery({
    ...userPresenceQueryOptions({
      userId: user.id,
      viewerId: session?.user?.id ?? null,
    }),
    enabled: !isSessionPending,
  });
  const href = userProfileHref(user.nameCode);

  const canFollow =
    !isSessionPending &&
    session?.user?.id !== user.id &&
    user.allowFollowers !== false;

  return (
    <div
      className={cn(
        "flex flex-col",
        fadeIn &&
          "ease-fluid transition-opacity duration-200 motion-reduce:transition-none starting:opacity-0",
      )}
    >
      <div
        aria-hidden="true"
        className={cn("relative shrink-0", compact ? "h-16" : "h-28")}
        data-slot="user-preview-cover"
        style={userCoverStyle(user.avatarColor)}
      >
        <UserCoverImage className="absolute inset-0" url={user.coverUrl} />
      </div>

      <div
        className={cn(
          "flex flex-col",
          compact ? "gap-2 px-3 pb-3" : "gap-3 px-4 pb-4",
        )}
      >
        <PreviewAvatarRow
          canFollow={canFollow}
          compact={compact}
          presence={presence}
          user={user}
        />

        <PreviewIdentity
          compact={compact}
          isPresencePending={isSessionPending || isPresencePending}
          presence={presence}
          user={user}
        />

        {user.headline ? (
          <p
            className={cn(
              "text-foreground text-sm leading-relaxed text-pretty wrap-anywhere",
              compact ? "line-clamp-2" : "line-clamp-3",
            )}
          >
            {user.headline}
          </p>
        ) : null}

        <ProfileStats
          compact={compact}
          className={cn("border-t", compact ? "pt-1" : "pt-2")}
          reputation={user.reputation}
        >
          <ProfileActivityStats
            user={user}
            viewerId={session?.user?.id ?? null}
          />
        </ProfileStats>

        {session?.user?.isModerator ? (
          <ModeratorWarnings compact={compact} userId={user.id} />
        ) : null}

        <Link
          className={cn(
            buttonVariants({
              size: compact ? "sm" : "default",
              variant: "outline",
            }),
            "w-full",
          )}
          to={href}
        >
          <UserIcon aria-hidden="true" weight="duotone" />
          {t("view_profile")}
        </Link>
      </div>
    </div>
  );
};

const PreviewBody = ({
  nameCode,
  surface,
}: {
  nameCode: string;
  surface: UserPreviewSurface;
}) => {
  const t = useTranslations("core.profile");
  const query = useQuery(userProfileQueryOptions({ nameCode }));
  const [replacesSkeleton] = React.useState(query.isPending);
  const title =
    surface === "sheet" ? (
      <DrawerTitle className="sr-only">
        {t("preview.sheet_title", { nameCode })}
      </DrawerTitle>
    ) : null;

  if (query.isPending) {
    return (
      <>
        {title}
        <UserPreviewSkeleton compact={surface === "card"} />
      </>
    );
  }

  if (query.isError) {
    const notFound = isProfileNotFound(query.error);

    return (
      <>
        {title}
        <Empty className="p-6" role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {notFound ? (
                <UserMinusIcon aria-hidden="true" weight="duotone" />
              ) : (
                <IdentificationCardIcon aria-hidden="true" weight="duotone" />
              )}
            </EmptyMedia>
            <EmptyTitle>
              {notFound ? t("notFound.title") : t("preview.load_error.title")}
            </EmptyTitle>
            <EmptyDescription>
              {notFound ? t("notFound.desc") : t("preview.load_error.desc")}
            </EmptyDescription>
          </EmptyHeader>
          {notFound ? null : (
            <EmptyContent>
              <Button
                isLoading={query.isFetching}
                onClick={() => void query.refetch()}
                size="sm"
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden="true" />
                {t("preview.retry")}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      </>
    );
  }

  return (
    <>
      {title}
      <PreviewProfile
        compact={surface === "card"}
        fadeIn={replacesSkeleton}
        user={query.data}
      />
    </>
  );
};

/**
 * The user preview's content: loads its messages and the member's public
 * profile, showing a skeleton until both arrive. Moderators also get the
 * member's warning summary. Lazy-loaded by `UserPreview` when it opens.
 */
export const UserPreviewCard = ({
  nameCode,
  surface = "card",
}: {
  nameCode: string;
  surface?: UserPreviewSurface;
}) => (
  <RouteMessages namespaces={USER_PREVIEW_NAMESPACES}>
    <PreviewBody nameCode={nameCode} surface={surface} />
  </RouteMessages>
);

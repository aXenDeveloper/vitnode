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
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import { useSessionQuery } from "@/tanstack/auth/session-query";
import { MemberFollowButton } from "@/tanstack/follow/member";
import { RouteMessages } from "@/tanstack/i18n/route-messages";
import { ModcpRequestError } from "@/views/moderation/modcp/modcp-query";
import { memberStandingQueryOptions } from "@/views/moderation/warnings/warnings-api";
import { userPresenceQueryOptions } from "@/views/presence/presence-query";
import { userCoverStyle } from "@/views/profile/images/cover-style";
import { ProfileContentCount } from "@/views/profile/profile-content-count";
import {
  isProfileNotFound,
  type UserProfile,
  userProfileQueryOptions,
} from "@/views/profile/profile-query";
import { ReputationChip } from "@/views/profile/reputation-chip";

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
import { SlidingNumber } from "./ui/sliding-number";
import { countFormatter } from "./ui/sliding-number-utils";
import { UserCoverImage } from "./user-cover-image";
import { UserPresenceStatus } from "./user-presence-status";
import { UserPreviewSkeleton } from "./user-preview-skeleton";
import { userProfileHref } from "./user-profile-href";

const USER_PREVIEW_NAMESPACES = ["core.global", "core.profile"] as const;
const AVATAR_SIZE = 72;
const PRESENCE_DOT_SIZE = 12;
const CIRCLE_EDGE_INSET_AT_45_DEG = (1 - Math.SQRT1_2) / 2;

/** Where the preview renders: a hover card, or a bottom sheet on touch screens. */
export type UserPreviewSurface = "card" | "sheet";

const PresenceAvatar = ({
  presence,
  user,
}: {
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
  const offset = Math.round(
    AVATAR_SIZE * CIRCLE_EDGE_INSET_AT_45_DEG - PRESENCE_DOT_SIZE / 2,
  );

  return (
    <span className="relative inline-flex size-fit shrink-0">
      <Avatar
        alt=""
        className="ring-popover size-18 ring-4"
        size={AVATAR_SIZE}
        user={user}
      />
      {label ? (
        <span
          aria-label={label}
          className={cn(
            "ring-popover absolute size-3 rounded-full ring-2",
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

/** One inline stat: the number in bold, its label muted after it. */
const Stat = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex items-center gap-1.5 text-sm">
    <dt className="text-muted-foreground order-2">{label}</dt>
    <dd className="text-foreground order-1 font-semibold tabular-nums">
      {children}
    </dd>
  </div>
);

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

const ModeratorWarnings = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.profile.preview.warnings");
  const tPreview = useTranslations("core.profile.preview");
  const query = useQuery(memberStandingQueryOptions(userId));

  if (query.isPending) {
    return <Skeleton className="h-14 rounded-lg" />;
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
          <ArrowClockwiseIcon aria-hidden="true" weight="duotone" />
          {tPreview("retry")}
        </Button>
      </div>
    );
  }

  const { activePoints, hiddenWarnings, warnings } = query.data;
  const active = warnings.filter(warning => warning.status === "active").length;
  const total = warnings.length + hiddenWarnings;
  const flagged = activePoints > 0;

  return (
    <section aria-label={t("label")}>
      <div
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2.5",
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
          <p className="text-muted-foreground text-sm">
            {total === 0 ? t("clean") : t("summary", { active, total })}
          </p>
        </div>
        {total > 0 ? (
          <Link
            className="text-foreground focus-visible:ring-ring/50 inline-flex shrink-0 items-center gap-0.5 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            to={`/modcp/warnings?user=${userId}`}
          >
            {t("review")}
            <CaretRightIcon
              aria-hidden="true"
              className="size-4"
              weight="duotone"
            />
          </Link>
        ) : null}
      </div>
    </section>
  );
};

const PreviewProfile = ({
  fadeIn,
  user,
}: {
  fadeIn: boolean;
  user: UserProfile;
}) => {
  const t = useTranslations("core.profile.preview");
  const tStats = useTranslations("core.profile.stats");
  const locale = useLocale();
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
        className="relative h-28 shrink-0"
        data-slot="user-preview-cover"
        style={userCoverStyle(user.avatarColor)}
      >
        <UserCoverImage className="absolute inset-0" url={user.coverUrl} />
      </div>

      <div className="flex flex-col gap-3 px-4 pb-4">
        {/* The avatar rises halfway into the cover; Follow sits at the row's end, a little under the cover's edge. */}
        <div className="-mt-9 flex items-start justify-between gap-3">
          <PresenceAvatar presence={presence} user={user} />
          {canFollow ? (
            <div className="pt-12">
              <MemberFollowButton hideCount userId={user.id} />
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            className="text-foreground focus-visible:ring-ring/50 truncate rounded-sm text-lg font-semibold tracking-tight underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            to={href}
          >
            {user.name}
          </Link>
          <p className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
            <span className="truncate">@{user.nameCode}</span>
            <span aria-hidden="true">·</span>
            <RoleFormat role={user.role} />
          </p>
          <PresenceLine
            isPending={isSessionPending || isPresencePending}
            presence={presence}
          />
        </div>

        {user.headline ? (
          <p className="text-foreground line-clamp-3 text-sm leading-relaxed text-pretty wrap-anywhere">
            {user.headline}
          </p>
        ) : null}

        <dl className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Stat label={tStats("content")}>
            <ProfileContentCount
              pendingClassName="my-0.5 h-4 w-6"
              userId={user.id}
            />
          </Stat>
          <Stat label={tStats("reputation")}>
            <ReputationChip value={user.reputation ?? 0} />
          </Stat>
          {typeof user.followersCount === "number" ? (
            <Stat label={tStats("followers", { count: user.followersCount })}>
              <SlidingNumber
                formatter={countFormatter(locale, false)}
                value={user.followersCount}
              />
            </Stat>
          ) : null}
        </dl>

        {session?.user?.isModerator ? (
          <ModeratorWarnings userId={user.id} />
        ) : null}

        <Link
          className={cn(buttonVariants({ variant: "outline" }), "w-full")}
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
        <UserPreviewSkeleton />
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
                <ArrowClockwiseIcon aria-hidden="true" weight="duotone" />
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
      <PreviewProfile fadeIn={replacesSkeleton} user={query.data} />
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

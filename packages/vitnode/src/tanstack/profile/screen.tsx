import {
  useQuery,
  useQueryClient,
  useQueryErrorResetBoundary,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CatchBoundary, Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  BanIcon,
  HistoryIcon,
  RotateCwIcon,
  UserRoundPenIcon,
} from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import type { SearchTimelineOwner } from "@/views/search/types";

import { IgnoredContent } from "@/components/ignored-content";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { UserPresenceStatus } from "@/components/user-presence-status";
import { userBlockStatusQueryOptions } from "@/views/blocks/blocks-query";
import {
  USER_BLOCK_LEVEL_ICON,
  useUserBlockLevel,
} from "@/views/blocks/use-user-block-level";
import { USER_HEADER_HREF } from "@/views/layouts/theme/header/user/user-header-model";
import { userPresenceQueryOptions } from "@/views/presence/presence-query";
import { ProfileContent } from "@/views/profile/profile-content";
import { ProfileFollowStats } from "@/views/profile/profile-follows";
import { userProfileQueryKey } from "@/views/profile/profile-query";
import { profileTimelineQueryOptions } from "@/views/profile/profile-timeline-query";
import {
  ProfileWarnings,
  ProfileWarningsSkeleton,
} from "@/views/profile/warnings/profile-warnings";
import { SearchFeedList } from "@/views/search/search-feed-content";
import { SearchTimelineSkeleton } from "@/views/search/search-timeline-skeleton";

import { useSessionQuery } from "../auth/session-query";
import { MemberFollowButton } from "../follow/member";
import { useLocale } from "../i18n/locale";
import { RouteMessages } from "../i18n/route-messages";
import { REPORT_NAMESPACES } from "../moderation/report-button";
import { ProfileMenu } from "./menu";
import { useOwnUserImageEditor } from "./own-image-editor";
import { userProfileQuery } from "./query";
import { PROFILE_NAMESPACES } from "./route";

export interface ProfileRouteProps {
  children?: React.ReactNode;
  nameCode: string;
}

const EditProfileAction = () => {
  const t = useTranslations("core.profile");

  return (
    <Link
      className={cn(buttonVariants({ variant: "outline" }))}
      to={USER_HEADER_HREF.settings}
    >
      <UserRoundPenIcon aria-hidden="true" />
      {t("editProfile")}
    </Link>
  );
};

const ProfilePresence = ({
  userId,
  viewerId,
  viewerKnown,
}: {
  userId: number;
  viewerId: null | number;
  viewerKnown: boolean;
}) => {
  const t = useTranslations("core.profile");
  // Browser-only, keyed by viewer: it never lands in SSR output or the page
  // cache, and waits for the session so a guest's answer isn't fetched first.
  const { data, isPending } = useQuery({
    ...userPresenceQueryOptions({ userId, viewerId }),
    enabled: viewerKnown,
  });

  // Holds the status line's spot: on phones it wraps below the name, so
  // arriving late would push the whole profile down.
  if (isPending) return <Skeleton className="h-5 w-24" />;
  if (!data) return null;

  return (
    <p className="flex items-center" data-slot="profile-presence">
      <span className="sr-only">{t("presence")}: </span>
      <UserPresenceStatus presence={data} variant="full" />
    </p>
  );
};

const ProfileWarningsSlot = ({
  isOwner,
  userId,
}: {
  isOwner: boolean;
  userId: number;
}) => (
  <React.Suspense fallback={<ProfileWarningsSkeleton withAction={!isOwner} />}>
    <RouteMessages namespaces={REPORT_NAMESPACES}>
      <ProfileWarnings isOwner={isOwner} userId={userId} />
    </RouteMessages>
  </React.Suspense>
);

// Suspense, not `isPending`: the loader streams this query, so a plain read
// renders the skeleton on the server and the list in the browser.
const ProfileTimelineList = ({
  owner,
  viewerId,
}: {
  owner: SearchTimelineOwner;
  viewerId: null | number;
}) => {
  const locale = useLocale();
  const query = useSuspenseInfiniteQuery(
    profileTimelineQueryOptions({ locale, userId: owner.id, viewerId }),
  );

  return <SearchFeedList owner={owner} query={query} variant="timeline" />;
};

const ProfileTimelineError = ({ reset }: { reset: () => void }) => {
  const t = useTranslations("core.profile.timeline_load_error");
  const tErrors = useTranslations("core.global.errors");
  const { reset: resetQueries } = useQueryErrorResetBoundary();

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HistoryIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          onClick={() => {
            resetQueries();
            reset();
          }}
          variant="outline"
        >
          <RotateCwIcon aria-hidden="true" />
          {tErrors("try_again")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

const ProfileTimeline = ({
  owner,
  viewerId,
}: {
  owner: SearchTimelineOwner;
  viewerId: null | number;
}) => {
  const t = useTranslations("core.profile");
  const titleId = React.useId();

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h2
        className="text-foreground text-lg font-semibold text-balance"
        id={titleId}
      >
        {t("timeline")}
      </h2>
      <CatchBoundary
        errorComponent={ProfileTimelineError}
        getResetKey={() => `${owner.id}:${viewerId}`}
      >
        <React.Suspense fallback={<SearchTimelineSkeleton />}>
          <IgnoredContent
            authorId={owner.id}
            className="rounded-lg border border-dashed px-4"
          >
            <ProfileTimelineList owner={owner} viewerId={viewerId} />
          </IgnoredContent>
        </React.Suspense>
      </CatchBoundary>
    </section>
  );
};

/** "Ignored" or "Blocked" beside the menu, once the viewer's lists load. */
const ProfileBlockBadge = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.profile.blocks.badge");
  const level = useUserBlockLevel(userId);
  if (!level) return null;
  const Icon = USER_BLOCK_LEVEL_ICON[level];

  return (
    <Badge
      className={level === "block" ? "text-destructive" : undefined}
      variant="outline"
    >
      <Icon aria-hidden="true" />
      {t(level)}
    </Badge>
  );
};

/** What a member sees on the profile of someone who blocked them. */
const BlockedByNotice = ({ name }: { name: string }) => {
  const t = useTranslations("core.profile.blocks.blocked_by");

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BanIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{t("title", { name })}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

const ProfileScreen = ({ children, nameCode }: ProfileRouteProps) => {
  const { data: user } = useSuspenseQuery(userProfileQuery(nameCode));
  const { data: session, isPending: isSessionPending } = useSessionQuery();
  const queryClient = useQueryClient();
  const viewerId = session?.user?.id ?? null;
  const isOwner = viewerId === user.id;
  const refresh = React.useCallback(
    async () =>
      await queryClient.invalidateQueries({
        queryKey: userProfileQueryKey(nameCode),
      }),
    [nameCode, queryClient],
  );
  const editor = useOwnUserImageEditor({ enabled: isOwner, refresh });
  // Suspends with the profile: the server render already knows, so a
  // blocker's profile never flashes and then disappears.
  const {
    data: { blocksYou: blocksViewer },
  } = useSuspenseQuery(
    userBlockStatusQueryOptions({ userId: user.id, viewerId }),
  );

  const followButton =
    user.allowFollowers === false || blocksViewer ? null : (
      <MemberFollowButton
        onChange={() => {
          void refresh();
        }}
        userId={user.id}
      />
    );
  const action = isOwner ? (
    <EditProfileAction />
  ) : followButton || viewerId !== null ? (
    <div className="flex items-center gap-2 self-center sm:self-auto">
      {followButton}
      {viewerId === null ? null : (
        <>
          <ProfileBlockBadge userId={user.id} />
          <ProfileMenu
            user={{ id: user.id, name: user.name, nameCode: user.nameCode }}
            viewerId={viewerId}
          />
        </>
      )}
    </div>
  ) : null;

  return (
    <ProfileContent
      action={action}
      aside={
        (isOwner || session?.user?.isModerator) && !blocksViewer ? (
          <ProfileWarningsSlot isOwner={isOwner} userId={user.id} />
        ) : null
      }
      editor={editor}
      presence={
        <ProfilePresence
          userId={user.id}
          viewerId={viewerId}
          viewerKnown={!isSessionPending}
        />
      }
      restricted={
        blocksViewer ? <BlockedByNotice name={user.name} /> : undefined
      }
      stats={
        typeof user.followersCount === "number" && !blocksViewer ? (
          <ProfileFollowStats
            canOpen={
              user.showFollows !== false ||
              isOwner ||
              !!session?.user?.isModerator ||
              !!session?.user?.isAdmin
            }
            followersCount={user.followersCount}
            followingCount={user.followingCount ?? 0}
            userId={user.id}
            viewerId={viewerId}
          />
        ) : null
      }
      user={user}
    >
      <ProfileTimeline owner={user} viewerId={viewerId} />
      {children}
    </ProfileContent>
  );
};

export const ProfileRouteContent = ({
  children,
  nameCode,
}: ProfileRouteProps) => (
  <RouteMessages namespaces={PROFILE_NAMESPACES}>
    <ProfileScreen nameCode={nameCode}>{children}</ProfileScreen>
  </RouteMessages>
);

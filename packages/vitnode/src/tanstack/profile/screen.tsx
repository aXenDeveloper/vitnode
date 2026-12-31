import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  ArrowClockwiseIcon,
  BooksIcon,
  ClockCounterClockwiseIcon,
  LockIcon,
  ProhibitIcon,
  UserCheckIcon,
  UserGearIcon,
} from "@phosphor-icons/react/ssr";
import {
  useQuery,
  useQueryClient,
  useQueryErrorResetBoundary,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CatchBoundary, Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ProfileExtensionProps } from "@/lib/profile-menu";
import type { SearchTimelineOwner } from "@/views/search/types";

import { IgnoredContent } from "@/components/ignored-content";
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
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@/components/ui/tabs";
import { UserPresenceStatus } from "@/components/user-presence-status";
import { PROFILE_TIMELINE_TAB } from "@/lib/profile-menu";
import { userBlockStatusQueryOptions } from "@/views/blocks/blocks-query";
import {
  USER_BLOCK_LEVEL_ICON,
  useUserBlockLevel,
} from "@/views/blocks/use-user-block-level";
import { useUserBlockActions } from "@/views/blocks/user-block-menu";
import { USER_HEADER_HREF } from "@/views/layouts/theme/header/user/user-header-model";
import { userPresenceQueryOptions } from "@/views/presence/presence-query";
import {
  ProfileFieldsList,
  useProfileFieldAnswers,
} from "@/views/profile-fields/profile-fields-about";
import { ProfileBrowse } from "@/views/profile/profile-browse";
import { ProfileBadge, ProfileContent } from "@/views/profile/profile-content";
import { ProfileActivityStats } from "@/views/profile/profile-content-stat";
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
import { REPORT_NAMESPACES } from "../moderation/namespaces";
import {
  ProfileSlots,
  ProfileTabPanel,
  ProfileTabTitle,
  useProfileTabs,
} from "./extensions";
import { ProfileMenu } from "./menu";
import { useOwnUserImageEditor } from "./own-image-editor";
import { userProfileQuery } from "./query";
import { PROFILE_NAMESPACES } from "./route-search";

export interface ProfileRouteProps {
  children?: React.ReactNode;
  nameCode: string;
  /** Called with the tab the viewer opened, to keep it in the URL as `?tab=`. */
  onTabChange?: (tab: string) => void;
  /** Called when the viewer opens or leaves **Show all content**, to keep it in the URL as `?view=all`. */
  onViewChange?: (view: "all" | undefined) => void;
  /** The open tab's id from `?tab=`; Timeline when missing or unknown. */
  tab?: string;
  /** `all` from `?view=all`: browse all of the member's content. Kept in local state when left out. */
  view?: "all";
}

const EditProfileAction = ({
  size = "default",
}: {
  size?: "default" | "sm";
}) => {
  const t = useTranslations("core.profile");

  return (
    <Link
      className={cn(buttonVariants({ size, variant: "outline" }))}
      data-page-transition="fade"
      to={USER_HEADER_HREF.settings}
    >
      <UserGearIcon aria-hidden="true" weight="duotone" />
      {t("editProfile")}
    </Link>
  );
};

const ProfilePresence = ({
  data,
  isPending,
}: {
  data: undefined | UserPresence;
  isPending: boolean;
}) => {
  const t = useTranslations("core.profile");

  // Holds the status line's spot so arriving late never shifts the layout.
  if (isPending) return <Skeleton className="h-5 w-24" />;
  if (!data) return null;

  return (
    <p className="flex items-center" data-slot="profile-presence">
      <span className="sr-only">{t("presence")}: </span>
      <UserPresenceStatus
        className={cn(
          data.status === "online" && "text-foreground font-medium",
        )}
        presence={data}
        variant="full"
      />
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
          <ClockCounterClockwiseIcon aria-hidden="true" />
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
          <ArrowClockwiseIcon aria-hidden="true" />
          {tErrors("try_again")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

const TimelineFeed = ({
  owner,
  viewerId,
}: {
  owner: SearchTimelineOwner;
  viewerId: null | number;
}) => (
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
);

/** In the card's action row on desktop and beside Follow on mobile; icon only below lg, where the label stays spoken. */
const ShowAllContentButton = ({ onBrowse }: { onBrowse: () => void }) => {
  const t = useTranslations("core.profile");

  return (
    <>
      <Button
        aria-label={t("show_all_content")}
        className="lg:hidden"
        onClick={onBrowse}
        size="icon"
        variant="outline"
      >
        <BooksIcon aria-hidden="true" weight="duotone" />
      </Button>
      <Button
        className="hidden lg:inline-flex"
        onClick={onBrowse}
        variant="ghost"
      >
        <BooksIcon aria-hidden="true" weight="duotone" />
        {t("show_all_content")}
      </Button>
    </>
  );
};

/**
 * Timeline first, then the plugins' tabs (`profile.tabs`). Only the open tab
 * mounts, so a plugin tab's code and data load the first time it opens. With
 * no plugin tabs, the timeline keeps a plain heading instead of a lone tab.
 */
const ProfileTabs = ({
  extension,
  onTabChange,
  owner,
  tab,
}: {
  extension: ProfileExtensionProps;
  onTabChange?: (tab: string) => void;
  owner: SearchTimelineOwner;
  tab?: string;
}) => {
  const t = useTranslations("core.profile");
  const titleId = React.useId();
  const tabs = useProfileTabs(extension);
  const [openTab, setOpenTab] = React.useState(tab ?? PROFILE_TIMELINE_TAB);
  const [urlTab, setUrlTab] = React.useState(tab);
  // Back, or another member's profile, changes the tab in the URL.
  if (urlTab !== tab) {
    setUrlTab(tab);
    setOpenTab(tab ?? PROFILE_TIMELINE_TAB);
  }
  const active = tabs.some(({ definition }) => definition.id === openTab)
    ? openTab
    : PROFILE_TIMELINE_TAB;
  // Leave room for the compact profile header above the sticky day picker.
  const feed = (
    <div className="max-lg:[--timeline-top:7.5rem] max-sm:[--timeline-top:6.75rem]">
      <TimelineFeed owner={owner} viewerId={extension.viewerId} />
    </div>
  );

  if (tabs.length === 0) {
    return (
      <section aria-labelledby={titleId}>
        <h2 className="sr-only" id={titleId}>
          {t("timeline")}
        </h2>
        {feed}
      </section>
    );
  }

  return (
    <Tabs
      className="gap-4"
      onValueChange={value => {
        const next = String(value);
        setOpenTab(next);
        onTabChange?.(next);
      }}
      value={active}
    >
      {/* Padded so the focus ring isn't clipped when the tabs scroll sideways. */}
      <div className="-m-1 min-w-0 overflow-x-auto p-1">
        <TabsList aria-label={t("tabs")} className="shrink-0">
          <TabsTrigger value={PROFILE_TIMELINE_TAB}>
            <ClockCounterClockwiseIcon aria-hidden="true" />
            {t("timeline")}
          </TabsTrigger>
          {tabs.map(({ definition }) => {
            const Icon = definition.icon;

            return (
              <TabsTrigger key={definition.id} value={definition.id}>
                {Icon ? <Icon aria-hidden weight="duotone" /> : null}
                <ProfileTabTitle title={definition.title} />
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>
      <TabsPanels className="overflow-clip">
        <TabsContent value={PROFILE_TIMELINE_TAB}>{feed}</TabsContent>
        {tabs.map(registered => (
          <TabsContent
            key={registered.definition.id}
            value={registered.definition.id}
          >
            <ProfileTabPanel props={extension} tab={registered} />
          </TabsContent>
        ))}
      </TabsPanels>
    </Tabs>
  );
};

/** "Ignored" or "Blocked" on the cover, once the viewer's lists load. */
const ProfileBlockBadge = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.profile.blocks.badge");
  const level = useUserBlockLevel(userId);
  if (!level) return null;

  return (
    <ProfileBadge icon={USER_BLOCK_LEVEL_ICON[level]}>{t(level)}</ProfileBadge>
  );
};

const NoticeRow = ({
  children,
  description,
  icon: Icon,
  title,
  tone,
}: {
  children?: React.ReactNode;
  description: string;
  icon: typeof ProhibitIcon;
  title: string;
  tone: "destructive" | "muted";
}) => (
  <div className="flex min-w-0 flex-col items-center gap-5 text-center">
    <div className="flex flex-col items-center gap-3">
      <Icon
        aria-hidden
        className={cn(
          "size-10",
          tone === "destructive" ? "text-destructive" : "text-muted-foreground",
        )}
        weight="duotone"
      />
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-semibold tracking-tight text-balance wrap-anywhere">
          {title}
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      </div>
    </div>
    {children}
  </div>
);

/** What a member sees on the profile of someone who blocked them. */
const BlockedByNotice = ({ name }: { name: string }) => {
  const t = useTranslations("core.profile.blocks.blocked_by");

  return (
    <NoticeRow
      description={t("desc")}
      icon={LockIcon}
      title={t("title", { name })}
      tone="muted"
    />
  );
};

/** What a member sees on the profile of someone they blocked, with Unblock. */
const YouBlockedNotice = ({
  user,
  viewerId,
}: {
  user: { id: number; name: string; nameCode: string };
  viewerId: number;
}) => {
  const t = useTranslations("core.profile.blocks");
  const actions = useUserBlockActions({ user, viewerId });
  const [pending, setPending] = React.useState(false);

  return (
    <NoticeRow
      description={t("you_blocked.desc")}
      icon={ProhibitIcon}
      title={t("you_blocked.title", { name: user.name })}
      tone="destructive"
    >
      <Button
        className="w-full"
        isLoading={pending}
        onClick={async () => {
          setPending(true);
          try {
            await actions.unset();
          } finally {
            setPending(false);
          }
        }}
      >
        <UserCheckIcon aria-hidden="true" weight="duotone" />
        {t("unblock")}
      </Button>
    </NoticeRow>
  );
};

/** Who is looking at the profile, and what they may open on it. */
const useProfileViewer = (userId: number) => {
  const { data: session, isPending } = useSessionQuery();
  const viewer = session?.user;
  const id = viewer?.id ?? null;
  const isOwner = id === userId;
  const isModerator = !!viewer?.isModerator;

  return {
    canSeeFollows: isOwner || isModerator || !!viewer?.isAdmin,
    canSeeWarnings: isOwner || isModerator,
    id,
    isOwner,
    isPending,
  };
};

/** Whether **Show all content** is open: from the URL when it is kept there. */
const useBrowseView = ({
  onViewChange,
  view,
}: Pick<ProfileRouteProps, "onViewChange" | "view">) => {
  const [localView, setLocalView] = React.useState<"all">();

  return {
    browsing: (onViewChange ? view : localView) === "all",
    setView: (next: "all" | undefined) => {
      setLocalView(next);
      onViewChange?.(next);
    },
  };
};

/** Edit profile for the owner, Follow for everybody else. */
const ProfileLead = ({
  isOwner,
  size,
  userId,
}: {
  isOwner: boolean;
  size: "default" | "sm";
  userId: number;
}) =>
  isOwner ? (
    <EditProfileAction size={size} />
  ) : (
    <div className="shrink-0">
      <MemberFollowButton hideCount size={size} userId={userId} />
    </div>
  );

/**
 * The card's action row, or `null` when it would be empty. Mobile: clustered
 * beside Follow opposite the avatar. Desktop: lead left, Show all content and
 * ⋯ pushed right.
 */
const profileActionRow = ({
  browseButton,
  lead,
  menu,
}: {
  browseButton: React.ReactNode;
  lead: React.ReactNode;
  menu: React.ReactNode;
}): React.ReactNode =>
  lead || browseButton || menu ? (
    <>
      {lead}
      {browseButton || menu ? (
        <div className="flex items-center gap-2 lg:ms-auto lg:gap-1">
          {browseButton}
          {menu}
        </div>
      ) : null}
    </>
  ) : null;

/** What stands in for the profile when either member blocked the other. */
const profileRestriction = ({
  blocksViewer,
  isBlocked,
  user,
  viewerId,
}: {
  blocksViewer: boolean;
  /** The viewer blocked this member. */
  isBlocked: boolean;
  user: React.ComponentProps<typeof YouBlockedNotice>["user"];
  viewerId: null | number;
}): React.ReactNode => {
  if (blocksViewer) return <BlockedByNotice name={user.name} />;
  if (isBlocked && viewerId !== null) {
    return <YouBlockedNotice user={user} viewerId={viewerId} />;
  }

  return undefined;
};

const ProfileScreen = ({
  children,
  nameCode,
  onTabChange,
  onViewChange,
  tab,
  view,
}: ProfileRouteProps) => {
  const { data: user } = useSuspenseQuery(userProfileQuery(nameCode));
  const viewer = useProfileViewer(user.id);
  const { id: viewerId, isOwner } = viewer;
  const queryClient = useQueryClient();
  const { browsing, setView } = useBrowseView({ onViewChange, view });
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
  const blockLevel = useUserBlockLevel(user.id);
  // Browser-only, keyed by viewer: never lands in SSR output or the page
  // cache, and waits for the session so a guest's answer isn't fetched first.
  const presenceQuery = useQuery({
    ...userPresenceQueryOptions({ userId: user.id, viewerId }),
    enabled: !viewer.isPending,
  });
  const profileFields = useProfileFieldAnswers({
    sessionPending: viewer.isPending,
    userId: user.id,
    viewerId,
  });
  const menuUser = { id: user.id, name: user.name, nameCode: user.nameCode };
  const extension: ProfileExtensionProps = {
    isOwner,
    user: menuUser,
    viewerId,
  };

  const isBlocked = blockLevel === "block";
  const canFollow =
    user.allowFollowers !== false && !blocksViewer && !isBlocked;
  const renderLead = (size: "default" | "sm") =>
    isOwner || canFollow ? (
      <ProfileLead isOwner={isOwner} size={size} userId={user.id} />
    ) : null;
  const restricted = profileRestriction({
    blocksViewer,
    isBlocked,
    user: menuUser,
    viewerId,
  });

  // Hidden while browsing: the browse view has its own way back.
  const browseButton =
    browsing || restricted ? null : (
      <ShowAllContentButton
        onBrowse={() => {
          setView("all");
        }}
      />
    );
  const menu =
    isOwner || viewerId === null ? null : (
      <ProfileMenu user={menuUser} viewerId={viewerId} />
    );
  const action = profileActionRow({
    browseButton,
    lead: renderLead("default"),
    menu,
  });

  return (
    <ProfileContent
      about={
        profileFields.length > 0 ? (
          <ProfileFieldsList fields={profileFields} />
        ) : null
      }
      action={action}
      aside={
        viewer.canSeeWarnings && !restricted ? (
          <ProfileWarningsSlot isOwner={isOwner} userId={user.id} />
        ) : null
      }
      badge={
        viewerId === null || isOwner ? null : (
          <ProfileBlockBadge userId={user.id} />
        )
      }
      editor={editor}
      header={<ProfileSlots pick="header" props={extension} />}
      presence={
        <ProfilePresence
          data={presenceQuery.data}
          isPending={viewer.isPending || presenceQuery.isPending}
        />
      }
      presenceData={presenceQuery.data}
      restricted={restricted}
      sidebar={<ProfileSlots pick="sidebar" props={extension} />}
      stats={
        <ProfileActivityStats
          canOpenFollows={user.showFollows !== false || viewer.canSeeFollows}
          onOpen={() => {
            setView("all");
          }}
          user={user}
          viewerId={viewerId}
        />
      }
      stickyAction={renderLead("sm")}
      titleAside={<ProfileSlots pick="title" props={extension} />}
      user={user}
      wide={browsing}
    >
      {browsing ? (
        <ProfileBrowse
          onExit={() => {
            setView(undefined);
          }}
          userId={user.id}
        />
      ) : (
        <>
          <ProfileTabs
            extension={extension}
            onTabChange={onTabChange}
            owner={user}
            tab={tab}
          />
          {children}
        </>
      )}
    </ProfileContent>
  );
};

export const ProfileRouteContent = ({
  children,
  ...props
}: ProfileRouteProps) => (
  <RouteMessages namespaces={PROFILE_NAMESPACES}>
    <ProfileScreen {...props}>{children}</ProfileScreen>
  </RouteMessages>
);

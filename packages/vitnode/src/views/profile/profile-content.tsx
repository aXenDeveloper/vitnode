import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { UserPresence } from "@vitnode/api/lib/user-presence";

import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { MotionFeatures } from "@/components/motion-features";
import { useDocumentBody } from "@/components/table/use-document-body";
import { Card, CardContent, CardFooter, CardPanel } from "@/components/ui/card";
import { UserCoverImage } from "@/components/user-cover-image";

import type { UserImageEditor } from "./images/types";
import type { UserProfile } from "./profile-query";

import { userCoverStyle } from "./images/cover-style";
import { SelfUserImageDialog } from "./images/self-image-dialog";
import { AboutSections, ProfileAboutDrawer } from "./profile-about";
import { ProfileBackLink } from "./profile-back-link";
import { ProfileIdentity } from "./profile-identity";
import { AvatarPresenceDot } from "./profile-presence-dot";
import { ProfileStats } from "./profile-stats";

export { ProfileSidebarSection } from "./profile-about";
export { ProfileStat } from "./profile-stats";

/** Where the sticky card sits under the site header. */
const STICK_AT = 96;
const EASE_FLUID = [0.22, 1, 0.36, 1] as const;

/**
 * `top` for the sticky card: the header offset while the card fits the
 * viewport; a negative top when it's taller, so it scrolls with the page and
 * sticks once its bottom edge shows - nothing is ever out of reach.
 */
const useStickyTop = (ref: React.RefObject<HTMLElement | null>) => {
  const [top, setTop] = React.useState(STICK_AT);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      setTop(Math.min(STICK_AT, window.innerHeight - el.offsetHeight - 16));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [ref]);

  return top;
};

/**
 * Compact mobile header that glides in under the site navbar once the profile
 * hero scrolls out of view, keeping the member's identity, live online status
 * and primary action one tap away.
 */
const MobileStickyProfileBar = ({
  presence,
  sentinelRef,
  stickyAction,
  user,
}: {
  presence: undefined | UserPresence;
  sentinelRef: React.RefObject<HTMLDivElement | null>;
  stickyAction?: React.ReactNode;
  user: UserProfile;
}) => {
  const tPresence = useTranslations("core.global.presence");
  const body = useDocumentBody();
  const reducedMotion = Boolean(useReducedMotion());
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 120);
      },
      {
        rootMargin: "-56px 0px 0px 0px",
        threshold: 0,
      },
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [sentinelRef]);

  if (!body) return null;

  const isOnline = presence?.status === "online";

  return createPortal(
    <MotionFeatures>
      <AnimatePresence>
        {visible ? (
          <m.div
            animate={{ opacity: 1, y: 0 }}
            className="fixed inset-x-0 z-30 sm:px-4 lg:hidden"
            data-page-chrome="profile-bar"
            exit={{
              opacity: 0,
              y: reducedMotion ? 0 : -10,
              transition: reducedMotion
                ? { duration: 0.01 }
                : { duration: 0.14, ease: EASE_FLUID },
            }}
            initial={{ opacity: 0, y: reducedMotion ? 0 : -12 }}
            style={{ top: "3.5rem" }}
            transition={
              reducedMotion
                ? { duration: 0.01 }
                : { duration: 0.2, ease: EASE_FLUID }
            }
          >
            <div className="bg-background/90 reduced-transparency:bg-background reduced-transparency:backdrop-blur-none container mx-auto flex items-center gap-2.5 border-b px-4 py-2 backdrop-blur-md sm:mt-2 sm:rounded-lg sm:border sm:shadow-sm">
              <span className="relative inline-flex size-fit shrink-0">
                <Avatar
                  alt=""
                  className="ring-background size-8 rounded-full ring-2"
                  size={32}
                  user={user}
                />
                <AvatarPresenceDot dotSize={10} presence={presence} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-foreground truncate text-sm leading-tight font-semibold">
                  {user.name}
                </span>
                <span className="text-muted-foreground flex items-center gap-1.5 truncate text-xs leading-tight">
                  <span className="truncate">@{user.nameCode}</span>
                  {isOnline ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-success shrink-0 font-medium">
                        {tPresence("online")}
                      </span>
                    </>
                  ) : null}
                </span>
              </div>
              {stickyAction ? (
                <div className="shrink-0">{stickyAction}</div>
              ) : null}
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </MotionFeatures>,
    body,
  );
};

/** A small label next to the member's handle, such as "Ignored" or "Staff view". */
export const ProfileBadge = ({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon: PhosphorIcon;
}) => (
  <span className="bg-muted text-muted-foreground inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium">
    <Icon aria-hidden="true" className="size-3.5" weight="duotone" />
    {children}
  </span>
);

export interface ProfileContentProps {
  /**
   * Extra content of the **About** section, such as custom profile fields.
   * Pass nothing when there is nothing to show: on desktop the section only
   * renders for it.
   */
  about?: React.ReactNode;
  /** The card's first row on desktop and the avatar-opposite action cluster on mobile: follow, edit profile, the ⋯ menu. */
  action?: React.ReactNode;
  /** Under the stats in the card - the staff / own warnings standing, for example. */
  aside?: React.ReactNode;
  /** Labels after the handle and role, such as {@link ProfileBadge}. */
  badge?: React.ReactNode;
  /** The main column: the timeline, or anything the host adds. */
  children?: React.ReactNode;
  editor?: UserImageEditor;
  /** Above `children` in the main column - plugins' `profile.header` blocks, for example. */
  header?: React.ReactNode;
  /** Shown below the handle and repeated in the mobile About drawer. */
  presence?: React.ReactNode;
  /** Raw presence data for the mobile avatar status dot and sticky scroll bar. */
  presenceData?: UserPresence;
  /**
   * Shown in the card instead of the stats and About sections, with the
   * headline, role, `aside` and `children` left out - when the member blocked
   * the viewer, for example. The name, avatar and `action` stay.
   */
  restricted?: React.ReactNode;
  /** Extra sections after **About** and **Other roles** in the card - plugins' `profile.sidebar`, for example. */
  sidebar?: React.ReactNode;
  /** Stat cells (`ProfileStat`) before reputation, such as content and follower counts; the row splits evenly between them. */
  stats?: React.ReactNode;
  /** Primary action repeated in the compact mobile sticky header when scrolling past the hero (e.g. Follow or Edit profile). */
  stickyAction?: React.ReactNode;
  /** At the end of the name row, wrapping under the name when there's no room - plugins' `profile.title`, for example. Left out when `restricted`. */
  titleAside?: React.ReactNode;
  user: UserProfile;
  /**
   * `children` take the whole width and the card keeps only `action` and the
   * stats - for a full-width view like browsing all of the member's content.
   */
  wide?: boolean;
}

const ProfileCover = ({
  editor,
  user,
}: {
  editor?: UserImageEditor;
  user: UserProfile;
}) => (
  <div
    className="bg-muted relative h-32 overflow-hidden rounded-xl sm:h-48 lg:col-span-2 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-auto"
    data-slot="profile-cover"
    style={userCoverStyle(user.avatarColor)}
  >
    <UserCoverImage
      className="absolute inset-0"
      fetchPriority="high"
      url={user.coverUrl}
    />
    <ProfileBackLink />
    {editor ? (
      <div className="absolute inset-e-3 top-3">
        <SelfUserImageDialog
          editor={editor}
          hasImage={user.coverUrl !== null}
          kind="cover"
        />
      </div>
    ) : null}
  </div>
);

/** Why the rest of the profile is hidden, in place of the stats. */
const RestrictedCard = ({
  action,
  children,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <Card variant="secondary">
    <CardPanel className="p-4 sm:p-7">{children}</CardPanel>
    {action ? (
      <CardFooter className="hidden text-sm leading-relaxed lg:flex">
        {action}
      </CardFooter>
    ) : null}
  </Card>
);

/** Actions and stats: a card on desktop, only the stats strip on mobile. */
const StatsCard = ({
  action,
  reputation,
  stats,
}: {
  action?: React.ReactNode;
  reputation: UserProfile["reputation"];
  stats?: React.ReactNode;
}) => (
  <Card className="max-lg:contents">
    {action ? (
      <div className="hidden flex-wrap items-center gap-2 p-2 lg:flex">
        {action}
      </div>
    ) : null}
    <CardContent className="p-2 max-lg:contents">
      <ProfileStats
        className="max-lg:border-y max-lg:py-2"
        reputation={reputation}
      >
        {stats}
      </ProfileStats>
    </CardContent>
  </Card>
);

/** The right column on desktop, and the stats and About drawer on mobile. */
const ProfileSidebar = ({
  about,
  action,
  aside,
  presence,
  presenceData,
  restricted,
  sidebar,
  stats,
  user,
  wide,
}: Pick<
  ProfileContentProps,
  | "about"
  | "action"
  | "aside"
  | "presence"
  | "presenceData"
  | "restricted"
  | "sidebar"
  | "stats"
  | "user"
> & { wide: boolean }) => {
  const t = useTranslations("core.profile");
  const cardRef = React.useRef<HTMLElement>(null);
  const stickyTop = useStickyTop(cardRef);
  const [aboutOpen, setAboutOpen] = React.useState(false);
  const compact = wide || Boolean(restricted);

  return (
    <aside
      aria-label={t("about")}
      className={cn(
        // lg:me-6 mirrors the main column's lg:px-6, so both sides sit the same distance from the cover's edges.
        "relative flex flex-col gap-3 lg:col-start-2 lg:row-start-2 lg:me-6 lg:self-start",
        compact
          ? "lg:row-end-4"
          : "lg:sticky lg:top-(--profile-card-top) lg:row-end-5",
      )}
      ref={cardRef}
      style={{ "--profile-card-top": `${stickyTop}px` } as React.CSSProperties}
    >
      {/* Desktop card: actions, stats, aside and open About sections. */}
      {restricted ? (
        <RestrictedCard action={action}>{restricted}</RestrictedCard>
      ) : (
        <>
          <StatsCard
            action={action}
            reputation={user.reputation}
            stats={stats}
          />
          {compact ? null : (
            <AboutSections
              about={about}
              includeAbout={false}
              presence={presence}
              sidebar={sidebar}
              user={user}
            />
          )}
          {aside && !wide ? aside : null}
          {compact ? null : (
            <ProfileAboutDrawer
              about={about}
              onOpenChange={setAboutOpen}
              open={aboutOpen}
              presence={presence}
              presenceData={presenceData}
              sidebar={sidebar}
              user={user}
            />
          )}
        </>
      )}
    </aside>
  );
};

/**
 * The profile layout: a cover band (the photo, or a gradient in the
 * member's avatar color when there is none), the avatar rising into its bottom
 * edge beside the actions on mobile or beside the name on desktop, and a right
 * sidebar on large screens holding the actions, stats, `aside` and About / Other
 * roles sections. On mobile, online status and joined date sit visibly under
 * the handle, stats span a hairline strip, About / Other roles / plugin sidebar
 * sections open in a swipeable bottom drawer, and a compact sticky bar glides
 * in on scroll. `children` fill the main column under the name.
 *
 * @example
 * ```tsx
 * <ProfileContent action={<FollowButton />} stats={<ProfileStat icon={UsersIcon} label="Followers">{12}</ProfileStat>} user={user}>
 *   <Timeline />
 * </ProfileContent>
 * ```
 */
export const ProfileContent = ({
  about,
  action,
  aside,
  badge,
  children,
  editor,
  header,
  presence,
  presenceData,
  restricted,
  sidebar,
  stats,
  stickyAction,
  titleAside,
  user,
  wide = false,
}: ProfileContentProps) => {
  const sentinelRef = React.useRef<HTMLDivElement>(null);

  return (
    <>
      {restricted ? null : (
        <MobileStickyProfileBar
          presence={presenceData}
          sentinelRef={sentinelRef}
          stickyAction={stickyAction}
          user={user}
        />
      )}

      <div className="container mx-auto flex flex-col gap-5 p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[14rem_2rem_auto_1fr] lg:gap-x-8 lg:gap-y-0">
        <ProfileCover editor={editor} user={user} />
        <ProfileIdentity
          action={action}
          badge={badge}
          editor={editor}
          isRestricted={Boolean(restricted)}
          presence={presence}
          presenceData={presenceData}
          titleAside={titleAside}
          user={user}
        />

        {/* Zero-height sentinel watched by the mobile sticky header. */}
        <div
          aria-hidden="true"
          className="-my-2.5 h-px lg:hidden"
          ref={sentinelRef}
        />

        <ProfileSidebar
          about={about}
          action={action}
          aside={aside}
          presence={presence}
          presenceData={presenceData}
          restricted={restricted}
          sidebar={sidebar}
          stats={stats}
          user={user}
          wide={wide}
        />

        {restricted || !children ? null : (
          <div
            className={cn(
              "flex min-w-0 flex-col gap-6 lg:row-start-4 lg:px-6 lg:pt-6",
              wide ? "lg:col-span-2 lg:col-start-1" : "lg:col-start-1 lg:pe-0",
            )}
          >
            {header && !wide ? header : null}
            {children}
          </div>
        )}
      </div>
    </>
  );
};

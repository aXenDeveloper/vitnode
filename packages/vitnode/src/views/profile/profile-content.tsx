import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  CalendarDotsIcon,
  CaretRightIcon,
  InfoIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { createPortal } from "react-dom";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { MotionFeatures } from "@/components/motion-features";
import { RoleFormat } from "@/components/role-format";
import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { UserCoverImage } from "@/components/user-cover-image";
import { sharedPagePart } from "@/tanstack/view-transitions/shared";

import type { UserImageEditor } from "./images/types";
import type { UserProfile } from "./profile-query";

import { userCoverStyle } from "./images/cover-style";
import { SelfUserImageDialog } from "./images/self-image-dialog";
import { ReputationChip } from "./reputation-chip";

/** Where the sticky card sits under the site header. */
const STICK_AT = 96;
/** `(1 - cos 45°) / 2` as a percentage: where the 45° diagonal meets a circular avatar edge. */
const CIRCLE_EDGE_PERCENT_AT_45_DEG = ((1 - Math.SQRT1_2) / 2) * 100;
const EASE_FLUID = [0.22, 1, 0.36, 1] as const;

const emptySubscribe = () => () => undefined;

const useIsClient = () =>
  React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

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

/** Presence status dot anchored at 45° on an avatar's circular rim. */
const AvatarPresenceDot = ({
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
  const isClient = useIsClient();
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

  if (!isClient) return null;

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
    document.body,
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

/** One stat cell: the number above its label. */
export const ProfileStat = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: React.ReactNode;
}) => (
  <div className="relative flex min-w-0 flex-col-reverse gap-0.5">
    <dt className="text-muted-foreground text-xs">{label}</dt>
    <dd className="text-base font-semibold tracking-tight tabular-nums">
      {children}
    </dd>
  </div>
);

const ReputationStat = ({ value }: { value: number }) => {
  const t = useTranslations("core.profile.stats");

  return (
    <ProfileStat label={t("reputation")}>
      <ReputationChip value={value} />
    </ProfileStat>
  );
};

/**
 * A sidebar section: a quiet uppercase header with its icon and a rule running
 * to the card edge, then the body. Sections are always open.
 */
export const ProfileSidebarSection = ({
  children,
  icon: Icon,
  title,
}: {
  children: React.ReactNode;
  icon: PhosphorIcon;
  title: string;
}) => {
  const id = React.useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="text-muted-foreground flex items-center gap-2">
        <Icon
          aria-hidden="true"
          className="size-3.5 shrink-0"
          weight="duotone"
        />
        <h2 className="text-xs font-medium tracking-wide uppercase" id={id}>
          {title}
        </h2>
        <span aria-hidden="true" className="bg-border h-px min-w-4 flex-1" />
      </div>
      {children}
    </section>
  );
};

const AboutSections = ({
  about,
  includeAbout = true,
  presence,
  sidebar,
  user,
}: {
  about?: React.ReactNode;
  includeAbout?: boolean;
  presence?: React.ReactNode;
  sidebar?: React.ReactNode;
  user: UserProfile;
}) => {
  const t = useTranslations("core.profile");
  const format = useFormatter();
  const joinedAt = new Date(user.createdAt);

  return (
    <div className="flex flex-col gap-7 p-4 empty:hidden">
      {includeAbout ? (
        <ProfileSidebarSection icon={InfoIcon} title={t("about")}>
          <ul className="text-muted-foreground flex flex-col gap-1.5 text-sm">
            {presence ? <li className="flex min-w-0">{presence}</li> : null}
            <li className="flex min-w-0 items-center gap-2">
              <CalendarDotsIcon
                aria-hidden="true"
                className="size-4 shrink-0"
                weight="duotone"
              />
              <span className="sr-only">{t("memberSince")}: </span>
              <time dateTime={joinedAt.toISOString()}>
                {t("joined", {
                  date: format.dateTime(joinedAt, {
                    month: "short",
                    year: "numeric",
                  }),
                })}
              </time>
            </li>
          </ul>
          {about}
        </ProfileSidebarSection>
      ) : about ? (
        <ProfileSidebarSection icon={InfoIcon} title={t("about")}>
          {about}
        </ProfileSidebarSection>
      ) : null}

      {/* The primary role sits under the name; this lists the rest, if any. */}
      {user.secondaryRoles.length > 0 ? (
        <ProfileSidebarSection icon={SealCheckIcon} title={t("other_roles")}>
          <ul className="flex flex-wrap gap-1.5">
            {user.secondaryRoles.map(role => (
              <li
                className="bg-muted/60 inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium"
                key={role.id}
              >
                <RoleFormat role={role} />
              </li>
            ))}
          </ul>
        </ProfileSidebarSection>
      ) : null}
      {sidebar}
    </div>
  );
};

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
  /** Shown in the About section on desktop and inline under the handle on mobile. */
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

/**
 * The profile layout: a cover band (the photo, or a gradient in the
 * member's avatar color when there is none), the avatar rising into its bottom
 * edge beside the actions on mobile or beside the name on desktop, and a right
 * card on large screens holding the actions, stats, `aside` and About / Other
 * roles sections. On mobile, online status and joined date sit visibly under
 * the handle, stats span a hairline strip, About / Other roles / plugin sidebar
 * sections open in a swipeable bottom drawer, and a compact sticky bar glides
 * in on scroll. `children` fill the main column under the name.
 *
 * @example
 * ```tsx
 * <ProfileContent action={<FollowButton />} stats={<ProfileStat label="Followers">12</ProfileStat>} user={user}>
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
  const t = useTranslations("core.profile");
  const format = useFormatter();
  const cardRef = React.useRef<HTMLElement>(null);
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  const stickyTop = useStickyTop(cardRef);
  const [aboutOpen, setAboutOpen] = React.useState(false);
  const compact = wide || Boolean(restricted);
  const joinedAt = new Date(user.createdAt);
  const joinedLabel = t("joined", {
    date: format.dateTime(joinedAt, {
      month: "short",
      year: "numeric",
    }),
  });
  const statCells = restricted ? null : (
    <dl className="flex flex-wrap justify-between gap-x-4 gap-y-3">
      {stats}
      {typeof user.reputation === "number" ? (
        <ReputationStat value={user.reputation} />
      ) : null}
    </dl>
  );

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

        {/* Mobile: hover-card geometry — avatar rising into cover on the left,
            Follow + options opposite it on the right, full-width identity &
            online status underneath. Desktop (lg+): avatar beside name in col 1. */}
        <header
          className="relative -mt-14 flex min-w-0 flex-col gap-3 px-1 sm:-mt-16 lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:mt-0 lg:flex-row lg:items-start lg:gap-5 lg:px-6"
          data-slot="profile-identity"
        >
          <div className="flex items-start justify-between gap-2 lg:block lg:shrink-0">
            <div className="relative shrink-0">
              <Avatar
                className="ring-background size-20 rounded-full ring-4 sm:size-24"
                loading="eager"
                size={96}
                user={user}
                {...sharedPagePart("avatar")}
              />
              {editor ? (
                <div className="absolute -inset-e-2 -bottom-2">
                  <SelfUserImageDialog
                    editor={editor}
                    hasImage={user.avatarUrl !== null}
                    kind="avatar"
                  />
                </div>
              ) : (
                <AvatarPresenceDot presence={presenceData} />
              )}
            </div>

            {/* Header rises 2.25rem (sm: 2.75rem) into the cover; pt-12 / sm:pt-14 leaves 0.75rem under the cover edge even when actions wrap. */}
            {action ? (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-12 sm:pt-14 lg:hidden">
                {action}
              </div>
            ) : null}
          </div>

          {/* `titleAside` sits right of the name block, centred on it, and wraps under it when the row runs out of room. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3 lg:pt-10">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:min-w-48">
              <h1
                className="text-foreground w-fit max-w-full text-2xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl lg:text-4xl"
                {...sharedPagePart("title")}
              >
                {user.name}
              </h1>
              <p className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="truncate">@{user.nameCode}</span>
                {restricted ? null : (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="sr-only">{t("role")}: </span>
                    <RoleFormat role={user.role} />
                  </>
                )}
                {badge}
              </p>

              {/* Online status and joined date stay visible right under handle & role on mobile and desktop. */}
              {restricted ? null : (
                <div className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                  {presence ? (
                    <>
                      <span className="inline-flex min-w-0 items-center">
                        {presence}
                      </span>
                      <span aria-hidden="true" className="text-border">
                        ·
                      </span>
                    </>
                  ) : null}
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDotsIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                      weight="duotone"
                    />
                    <span className="sr-only">{t("memberSince")}: </span>
                    <time dateTime={joinedAt.toISOString()}>{joinedLabel}</time>
                  </span>
                </div>
              )}

              {user.headline && !restricted ? (
                <p className="text-foreground text-sm leading-relaxed text-pretty wrap-anywhere sm:text-base">
                  <span className="sr-only">{t("headline")}: </span>
                  {user.headline}
                </p>
              ) : null}
            </div>
            {titleAside && !restricted ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">
                {titleAside}
              </div>
            ) : null}
          </div>
        </header>

        {/* Zero-height sentinel watched by the mobile sticky header. */}
        <div
          aria-hidden="true"
          className="-my-2.5 h-px lg:hidden"
          ref={sentinelRef}
        />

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
          style={
            { "--profile-card-top": `${stickyTop}px` } as React.CSSProperties
          }
        >
          {/* Desktop card: actions, stats, aside and open About sections. */}
          {restricted ? (
            <Card variant="secondary">
              <CardPanel className="p-4 sm:p-7">{restricted}</CardPanel>
              {action ? (
                <CardFooter className="hidden text-sm leading-relaxed lg:flex">
                  {action}
                </CardFooter>
              ) : null}
            </Card>
          ) : (
            <>
              <div className="bg-card hidden flex-col overflow-hidden rounded-xl border shadow-lg shadow-black/10 lg:flex">
                <div className="flex flex-col gap-4 p-4">
                  {action ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {action}
                    </div>
                  ) : null}
                  {statCells}
                  {aside && !wide ? aside : null}
                </div>
                {compact ? null : (
                  <div className="has-[>div>*]:border-t">
                    <AboutSections
                      about={about}
                      includeAbout={false}
                      presence={presence}
                      sidebar={sidebar}
                      user={user}
                    />
                  </div>
                )}
              </div>

              {/* Mobile stats, warnings and About drawer. */}
              <div className="flex flex-col gap-3 lg:hidden">
                <div className="border-y py-3">{statCells}</div>
                {aside && !wide ? aside : null}
                {compact ? null : (
                  <Drawer onOpenChange={setAboutOpen} open={aboutOpen}>
                    <DrawerTrigger asChild>
                      <button
                        className="bg-card hover:bg-muted/50 ease-fluid focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-start transition-[background-color,scale] duration-150 outline-none focus-visible:ring-3 active:scale-98 motion-reduce:transition-none"
                        type="button"
                      >
                        <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg">
                          <InfoIcon
                            aria-hidden="true"
                            className="size-4"
                            weight="duotone"
                          />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-foreground text-sm font-medium">
                            {t("about_toggle", { name: user.name })}
                          </span>
                          <span className="text-muted-foreground truncate text-xs">
                            {t("about_toggle_desc")}
                          </span>
                        </span>
                        <CaretRightIcon
                          aria-hidden="true"
                          className="text-muted-foreground size-4 shrink-0"
                        />
                      </button>
                    </DrawerTrigger>
                    <DrawerContent
                      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
                    >
                      <DrawerHeader className="flex-row items-center gap-3 border-b text-start group-data-[swipe-direction=down]/drawer-content:text-start">
                        <span className="relative inline-flex size-fit shrink-0">
                          <Avatar
                            alt=""
                            className="ring-popover size-10 rounded-full ring-2"
                            size={40}
                            user={user}
                          />
                          <AvatarPresenceDot
                            dotSize={11}
                            presence={presenceData}
                            ringClassName="ring-popover"
                          />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <DrawerTitle className="truncate text-base font-semibold">
                            {user.name}
                          </DrawerTitle>
                          <DrawerDescription className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="truncate">@{user.nameCode}</span>
                            <span aria-hidden="true">·</span>
                            <span className="sr-only">{t("role")}: </span>
                            <RoleFormat role={user.role} />
                          </DrawerDescription>
                        </div>
                      </DrawerHeader>
                      <div className="max-h-[65dvh] overflow-y-auto">
                        <AboutSections
                          about={about}
                          presence={presence}
                          sidebar={sidebar}
                          user={user}
                        />
                      </div>
                    </DrawerContent>
                  </Drawer>
                )}
              </div>
            </>
          )}
        </aside>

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

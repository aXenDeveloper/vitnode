import type { UserPresence } from "@vitnode/api/lib/user-presence";

import { CalendarDotsIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { RoleFormat } from "@/components/role-format";
import { sharedPagePart } from "@/tanstack/view-transitions/shared";

import type { UserImageEditor } from "./images/types";
import type { UserProfile } from "./profile-query";

import { SelfUserImageDialog } from "./images/self-image-dialog";
import { JoinedDate } from "./profile-about";
import { AvatarPresenceDot } from "./profile-presence-dot";

const ProfileAvatar = ({
  editor,
  presenceData,
  user,
}: {
  editor?: UserImageEditor;
  presenceData?: UserPresence;
  user: UserProfile;
}) => (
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
);

/** Online status and the join date, under the handle. */
const ProfileMeta = ({
  presence,
  user,
}: {
  presence?: React.ReactNode;
  user: UserProfile;
}) => (
  <div className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
    {presence ? (
      <>
        <span className="inline-flex min-w-0 items-center">{presence}</span>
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
      <JoinedDate user={user} />
    </span>
  </div>
);

const ProfileName = ({
  badge,
  isRestricted,
  presence,
  user,
}: {
  badge?: React.ReactNode;
  isRestricted: boolean;
  presence?: React.ReactNode;
  user: UserProfile;
}) => {
  const t = useTranslations("core.profile");

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:min-w-48">
      <h1
        className="text-foreground w-fit max-w-full text-2xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl lg:text-4xl"
        {...sharedPagePart("title")}
      >
        {user.name}
      </h1>
      <p className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="truncate">@{user.nameCode}</span>
        {isRestricted ? null : (
          <>
            <span aria-hidden="true">·</span>
            <span className="sr-only">{t("role")}: </span>
            <RoleFormat role={user.role} />
          </>
        )}
        {badge}
      </p>

      {isRestricted ? null : <ProfileMeta presence={presence} user={user} />}

      {user.headline && !isRestricted ? (
        <p className="text-foreground text-sm leading-relaxed text-pretty wrap-anywhere sm:text-base">
          <span className="sr-only">{t("headline")}: </span>
          {user.headline}
        </p>
      ) : null}
    </div>
  );
};

/**
 * Mobile: hover-card geometry — avatar rising into cover on the left,
 * Follow + options opposite it on the right, full-width identity & online
 * status underneath. Desktop (lg+): avatar beside name in col 1.
 */
export const ProfileIdentity = ({
  action,
  badge,
  editor,
  isRestricted,
  presence,
  presenceData,
  titleAside,
  user,
}: {
  action?: React.ReactNode;
  badge?: React.ReactNode;
  editor?: UserImageEditor;
  isRestricted: boolean;
  presence?: React.ReactNode;
  presenceData?: UserPresence;
  titleAside?: React.ReactNode;
  user: UserProfile;
}) => (
  <header
    className="relative -mt-14 flex min-w-0 flex-col gap-3 px-1 sm:-mt-16 lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:mt-0 lg:flex-row lg:items-start lg:gap-5 lg:px-6"
    data-slot="profile-identity"
  >
    <div className="flex items-start justify-between gap-3 lg:block lg:shrink-0">
      <ProfileAvatar editor={editor} presenceData={presenceData} user={user} />

      {/* Header rises 2.25rem (sm: 2.75rem) into the cover; pt-12 / sm:pt-14 leaves 0.75rem under the cover edge even when actions wrap. */}
      {action ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-12 sm:pt-14 lg:hidden">
          {action}
        </div>
      ) : null}
    </div>

    {/* `titleAside` sits right of the name block, centred on it, and wraps under it when the row runs out of room. */}
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3 lg:pt-10">
      <ProfileName
        badge={badge}
        isRestricted={isRestricted}
        presence={presence}
        user={user}
      />
      {titleAside && !isRestricted ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">
          {titleAside}
        </div>
      ) : null}
    </div>
  </header>
);

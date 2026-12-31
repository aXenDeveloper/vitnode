import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  CalendarDotsIcon,
  CaretRightIcon,
  InfoIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { RoleFormat } from "@/components/role-format";
import {
  Card,
  CardContent,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";

import type { UserProfile } from "./profile-query";

import { AvatarPresenceDot } from "./profile-presence-dot";

/** A titled card in the desktop sidebar or the mobile About drawer. */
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
    <Card render={<section aria-labelledby={id} />} variant="secondary">
      <CardHeader>
        <CardIcon className="text-muted-foreground">
          <Icon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h2 id={id} />}>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
};

export const JoinedDate = ({ user }: { user: UserProfile }) => {
  const t = useTranslations("core.profile");
  const format = useFormatter();
  const joinedAt = new Date(user.createdAt);

  return (
    <>
      <span className="sr-only">{t("memberSince")}: </span>
      <time dateTime={joinedAt.toISOString()}>
        {t("joined", {
          date: format.dateTime(joinedAt, { month: "short", year: "numeric" }),
        })}
      </time>
    </>
  );
};

export const AboutSections = ({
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

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-3 empty:hidden",
        !includeAbout && "max-lg:hidden",
      )}
    >
      {includeAbout || about ? (
        <ProfileSidebarSection icon={InfoIcon} title={t("about")}>
          {includeAbout ? (
            <ul className="text-muted-foreground flex flex-col gap-1.5 text-sm">
              {presence ? <li className="flex min-w-0">{presence}</li> : null}
              <li className="flex min-w-0 items-center gap-2">
                <CalendarDotsIcon
                  aria-hidden="true"
                  className="size-4 shrink-0"
                  weight="duotone"
                />
                <JoinedDate user={user} />
              </li>
            </ul>
          ) : null}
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

/** The About sections behind one row, in a bottom drawer. Only below `lg`. */
export const ProfileAboutDrawer = ({
  about,
  onOpenChange,
  open,
  presence,
  presenceData,
  sidebar,
  user,
}: {
  about?: React.ReactNode;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  presence?: React.ReactNode;
  presenceData?: UserPresence;
  sidebar?: React.ReactNode;
  user: UserProfile;
}) => {
  const t = useTranslations("core.profile");

  return (
    <Drawer onOpenChange={onOpenChange} open={open}>
      <DrawerTrigger asChild>
        <button
          className="bg-card text-card-foreground hover:bg-muted/50 ease-fluid focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-start transition-[background-color,scale] duration-150 outline-none focus-visible:ring-3 motion-safe:active:scale-98 motion-reduce:transition-none lg:hidden"
          type="button"
        >
          <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg">
            <InfoIcon aria-hidden="true" className="size-4" weight="duotone" />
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
            className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
          />
        </button>
      </DrawerTrigger>
      <DrawerContent style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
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
        <div className="max-h-[65dvh] overflow-y-auto overscroll-contain p-4">
          <AboutSections
            about={about}
            presence={presence}
            sidebar={sidebar}
            user={user}
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
};

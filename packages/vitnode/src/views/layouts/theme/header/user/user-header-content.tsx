import {
  SignInIcon,
  SignOutIcon,
  SlidersHorizontalIcon,
  UserPlusIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { NewTabIndicator } from "@/components/new-tab-indicator";
import { ThemeSwitcherMenu } from "@/components/switchers/themes/theme-switcher-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenuIdentity } from "@/components/user-menu-identity";

import type { UserHeaderState, UserHeaderUser } from "./user-header-model";

import { EditWidgetsMenuItem } from "./edit-widgets-item";
import { USER_HEADER_HREF, userHeaderMenu } from "./user-header-model";

/** Reserve the guest controls' localized widths while a shared page resolves its session. */
export const UserHeaderSkeleton = () => {
  const t = useTranslations("core.global");

  return (
    <>
      <Skeleton className="size-9" />
      {(["login", "register"] as const).map(key => (
        <Skeleton className="pointer-events-none" key={key}>
          <span
            className={buttonVariants({
              variant: "ghost",
              className: "invisible",
            })}
          >
            {t(key)}
          </span>
        </Skeleton>
      ))}
    </>
  );
};

export type UserHeaderSignOut = () => Promise<void> | void;

const PreferencesMenu = ({
  languageSwitcher,
}: {
  languageSwitcher?: React.ReactNode;
}) => {
  const t = useTranslations("core.global");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button aria-label={t("preferences")} size="icon" variant="ghost" />
        }
      >
        <SlidersHorizontalIcon aria-hidden weight="duotone" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56 p-2">
        <ThemeSwitcherMenu />
        {languageSwitcher}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const AnonymousUserHeader = ({
  languageSwitcher,
}: {
  languageSwitcher?: React.ReactNode;
}) => {
  const t = useTranslations("core.global");

  return (
    <>
      <PreferencesMenu languageSwitcher={languageSwitcher} />

      <Link
        className={buttonVariants({ variant: "ghost" })}
        to={USER_HEADER_HREF.signIn}
      >
        <SignInIcon aria-hidden />
        {t("login")}
      </Link>

      <Link className={buttonVariants()} to={USER_HEADER_HREF.signUp}>
        <UserPlusIcon aria-hidden weight="duotone" />
        {t("register")}
      </Link>
    </>
  );
};

const AuthenticatedUserHeader = ({
  languageSwitcher,
  onSignOut,
  user,
}: {
  languageSwitcher?: React.ReactNode;
  onSignOut: UserHeaderSignOut;
  user: UserHeaderUser;
}) => {
  const t = useTranslations("core.global.user_bar");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button aria-label={user.name} size="icon" variant="ghost" />}
      >
        <Avatar size={24} user={user} />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64 p-2">
        <DropdownMenuLabel className="flex items-center gap-2 p-1 font-normal">
          <UserMenuIdentity user={user} />
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <EditWidgetsMenuItem />

        {userHeaderMenu(user).map(group => (
          <React.Fragment key={group[0].key}>
            <DropdownMenuGroup>
              {group.map(({ href, Icon, key, newTab }) => (
                <DropdownMenuItem
                  key={key}
                  render={
                    <Link target={newTab ? "_blank" : undefined} to={href} />
                  }
                >
                  <Icon aria-hidden weight="duotone" />
                  <span>{t(key)}</span>
                  {newTab && <NewTabIndicator />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>

            <DropdownMenuSeparator />
          </React.Fragment>
        ))}

        <DropdownMenuGroup>
          <ThemeSwitcherMenu />
          {languageSwitcher}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onSignOut} variant="destructive">
            <SignOutIcon aria-hidden />
            <span>{t("log_out")}</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const UserHeaderContent = ({
  languageSwitcher,
  onSignOut,
  state,
}: {
  languageSwitcher?: React.ReactNode;
  onSignOut: UserHeaderSignOut;
  state: UserHeaderState;
}) => {
  if (state.status === "loading") return <UserHeaderSkeleton />;

  if (state.status === "anonymous") {
    return <AnonymousUserHeader languageSwitcher={languageSwitcher} />;
  }

  return (
    <AuthenticatedUserHeader
      languageSwitcher={languageSwitcher}
      onSignOut={onSignOut}
      user={state.user}
    />
  );
};

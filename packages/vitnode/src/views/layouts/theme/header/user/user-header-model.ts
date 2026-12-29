import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  BookmarkSimpleIcon,
  FileIcon,
  GearSixIcon,
  KeyIcon,
  ShieldIcon,
  UserIcon,
} from "@phosphor-icons/react/ssr";

export interface UserHeaderUser {
  avatarColor: string;
  avatarUrl?: null | string;
  email: string;
  isAdmin: boolean;
  isModerator?: boolean;
  name: string;
  nameCode: string;
}

export type UserHeaderState =
  | { status: "anonymous" }
  | { status: "authenticated"; user: UserHeaderUser }
  | { status: "loading" };

export const USER_HEADER_HREF = {
  adminCp: "/admin",
  bookmarks: "/bookmarks",
  files: "/files",
  modCp: "/modcp/reports",
  settings: "/settings",
  signIn: "/login",
  signUp: "/register",
} as const;

export const userProfileHref = (nameCode: string): string =>
  `/users/${encodeURIComponent(nameCode)}`;

/** One item in the user menu; `key` is also its `core.global.user_bar` message key. */
export interface UserHeaderMenuItem {
  href: string;
  Icon: PhosphorIcon;
  key: UserHeaderMenuItemKey;
  /** Opens in a new tab, as the AdminCP link always has. */
  newTab?: boolean;
}

export type UserHeaderMenuItemKey =
  | "admin_cp"
  | "bookmarks"
  | "files"
  | "mod_cp"
  | "my_profile"
  | "settings";

/**
 * The signed-in visitor's menu in groups, with a separator after each: account
 * links, then staff links. Never returns an empty group; the component adds
 * sign-out itself.
 */
export const userHeaderMenu = (
  user: UserHeaderUser,
): UserHeaderMenuItem[][] => {
  const account: UserHeaderMenuItem[] = [
    {
      href: userProfileHref(user.nameCode),
      Icon: UserIcon,
      key: "my_profile",
    },
    {
      href: USER_HEADER_HREF.bookmarks,
      Icon: BookmarkSimpleIcon,
      key: "bookmarks",
    },
    { href: USER_HEADER_HREF.files, Icon: FileIcon, key: "files" },
    { href: USER_HEADER_HREF.settings, Icon: GearSixIcon, key: "settings" },
  ];

  const staff: UserHeaderMenuItem[] = [];
  if (user.isModerator) {
    staff.push({
      href: USER_HEADER_HREF.modCp,
      Icon: ShieldIcon,
      key: "mod_cp",
    });
  }
  if (user.isAdmin) {
    staff.push({
      href: USER_HEADER_HREF.adminCp,
      Icon: KeyIcon,
      key: "admin_cp",
      newTab: true,
    });
  }

  return staff.length > 0 ? [account, staff] : [account];
};

export const userHeaderState = ({
  isError = false,
  session,
}: {
  isError?: boolean;
  session?: undefined | { user: null | UserHeaderUser };
}): UserHeaderState => {
  if (session) {
    return session.user
      ? { status: "authenticated", user: session.user }
      : { status: "anonymous" };
  }

  return isError ? { status: "anonymous" } : { status: "loading" };
};

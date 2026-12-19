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

/**
 * One item in the user menu.
 *
 * `key` is both the React key and the `core.global.user_bar` message key, which
 * is deliberate: an item cannot exist without a label, and a second field
 * holding the same string is a second thing to keep in step.
 */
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
 * The signed-in visitor's menu, grouped exactly as it is drawn.
 *
 * Groups rather than a flat list because the separators are part of the design
 * and are not per-item: the account links are one block, the staff link its own,
 * and sign-out - which is not a link and so is not here - a third that the
 * component always appends. An empty group is never returned, so the component
 * can put a separator after every one of them without ever drawing a stray rule.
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

  const staff: UserHeaderMenuItem[] = [
    ...(user.isModerator
      ? [
          {
            href: USER_HEADER_HREF.modCp,
            Icon: ShieldIcon,
            key: "mod_cp" as const,
          },
        ]
      : []),
    ...(user.isAdmin
      ? [
          {
            href: USER_HEADER_HREF.adminCp,
            Icon: KeyIcon,
            key: "admin_cp" as const,
            newTab: true,
          },
        ]
      : []),
  ];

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

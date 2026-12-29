import { parseEmojiIcon } from "@vitnode/api/lib/emoji-icon";
import { cn } from "cn";

import { sharedItemPart } from "@/tanstack/view-transitions/shared";

import { Avatar } from "./avatar";
import { roleTextColor } from "./role-name";
import { EmojiIcon } from "./ui/emoji-icon";
import { userProfileHref } from "./user-profile-href";

const FALLBACK_AVATAR_COLOR = "64748b";

export type UserLabelProps = React.ComponentProps<"span"> & {
  /**
   * Puts the member's avatar before the name: `user.avatarUrl`, or a letter
   * on `user.avatarColor` (slate when that is missing too), in place of the
   * role's prefix icon. Defaults to `false`.
   */
  avatar?: boolean;
  /** The avatar's width and height in pixels. Defaults to `20`. */
  avatarSize?: number;
  /** Colors the name and adds the role's prefix icon, unless `avatar` is set. */
  format?: boolean;
  user: {
    /** The letter avatar's background, a hex color without `#`. */
    avatarColor?: string;
    /** The uploaded avatar, shown with `avatar`. */
    avatarUrl?: null | string;
    /** The real name the member chose to show; the API sends `null` otherwise. */
    fullName?: null | string;
    name: string;
    nameCode?: string;
    role: {
      color: null | string;
      prefix?: null | string;
    };
  };
};

/** The same presentation on plain names, links and preview triggers. */
export const userLabelProps = ({
  user,
  avatar = false,
  avatarSize = 20,
  format,
  className,
  style,
  ...props
}: UserLabelProps) => {
  const prefix = format && !avatar ? parseEmojiIcon(user.role.prefix) : null;
  const classes = cn(
    "inline-flex max-w-full min-w-0 items-center gap-1.5 font-medium",
    className,
  );
  const colorStyle: React.CSSProperties = {
    ...(format && user.role.color
      ? { color: roleTextColor(user.role.color) }
      : {}),
    ...style,
  };
  const content = (
    <>
      {avatar ? (
        <Avatar
          alt=""
          className="shrink-0"
          size={avatarSize}
          style={{ height: avatarSize, width: avatarSize }}
          user={{
            avatarColor: user.avatarColor ?? FALLBACK_AVATAR_COLOR,
            avatarUrl: user.avatarUrl,
            name: user.name,
            nameCode: user.nameCode ?? user.name,
          }}
        />
      ) : null}
      {!!prefix && <EmojiIcon value={prefix} />}
      <span
        className="truncate"
        // The profile's heading shows the nickname, so a full name stays put.
        {...(user.nameCode && !user.fullName
          ? sharedItemPart(userProfileHref(user.nameCode), "title")
          : {})}
      >
        {user.fullName ?? user.name}
      </span>
    </>
  );

  return { className: classes, style: colorStyle, ...props, children: content };
};

/** A non-interactive user name, safe inside a button. */
export const UserLabel = (props: UserLabelProps) => (
  <span {...userLabelProps(props)} />
);

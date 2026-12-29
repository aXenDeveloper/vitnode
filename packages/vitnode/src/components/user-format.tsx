import { Link } from "@tanstack/react-router";
import { cn } from "cn";

import { userLabelProps, type UserLabelProps } from "./user-label";
import { UserPreview } from "./user-preview";
import { userProfileHref } from "./user-profile-href";

export { userProfileHref } from "./user-profile-href";

/**
 * A user's name, optionally styled by their role, led by their avatar and
 * linked to their profile. Shows `user.fullName` in place of the nickname when
 * the API sends one. A linked name previews the member's profile - a hover
 * card with a mouse, a bottom sheet on touch screens - which fetches its own
 * data.
 */
export const UserFormat = ({
  link,
  preview = true,
  ...props
}: UserLabelProps & {
  /** Links to the profile page; needs `user.nameCode`. */
  link?: boolean;
  /**
   * With `link`, previews the member's profile: a hover card when the link is
   * hovered or focused, a bottom sheet when it is tapped on a touch screen
   * (the tap then opens the sheet instead of the profile). Turn it off inside
   * another hover card. Defaults to `true`.
   */
  preview?: boolean;
}) => {
  const { user } = props;
  const label = userLabelProps(props);
  if (!link || !user.nameCode) return <span {...label} />;

  const { className, children, style, title } = label;
  if (preview) {
    return (
      <UserPreview
        className={cn(className, "underline-offset-4 hover:underline")}
        nameCode={user.nameCode}
        style={style}
        title={title}
      >
        {children}
      </UserPreview>
    );
  }

  return (
    <Link
      className={cn(
        className,
        "focus-visible:ring-ring/50 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3",
      )}
      style={style}
      title={title}
      to={userProfileHref(user.nameCode)}
    >
      {children}
    </Link>
  );
};

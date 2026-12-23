import { useLocale } from "use-intl";

import type { RoleNameEntry } from "@/components/role-name";
import type {
  sharedItemPart,
  sharedPagePart,
  SharedPart,
} from "@/tanstack/view-transitions/shared";

import { Avatar } from "@/components/avatar";
import { resolveRoleName } from "@/components/role-name";
import { UserFormat } from "@/components/user-format";

export const StaffUserFormatContent = ({
  shared,
  user,
}: {
  /** Marks the avatar and name, so they travel between a list and a page. */
  shared: (
    part: SharedPart,
  ) => ReturnType<typeof sharedItemPart> | ReturnType<typeof sharedPagePart>;
  user: {
    avatarColor: string;
    name: string;
    nameCode: string;
    role: {
      color: null | string;
      id: number;
      name: RoleNameEntry[];
      prefix?: null | string;
    };
  };
}) => {
  const locale = useLocale();
  const roleName = resolveRoleName(user.role, locale);

  return (
    <div className="flex items-center gap-3">
      <Avatar size={32} user={user} {...shared("avatar")} />

      <div className="flex flex-col">
        <UserFormat className="w-fit" format user={user} {...shared("title")} />
        <span className="text-muted-foreground text-sm">
          @{user.nameCode}
          {roleName ? ` · ${roleName}` : ""}
        </span>
      </div>
    </div>
  );
};

import { Link } from "@tanstack/react-router";

import { Avatar } from "@/components/avatar";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";
import { ADMIN_USER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

/**
 * A member in an AdminCP table: avatar, name and `@nameCode` below it. The
 * name links to their AdminCP page for admins who may view users.
 */
export const AdminMemberCell = ({
  user,
}: {
  user: {
    avatarColor: string;
    avatarUrl?: null | string;
    id: number;
    name: string;
    nameCode: string;
  };
}) => {
  const canView = useAdminStaffPermission(ADMIN_USER_PERMISSIONS.view);

  const href = `/admin/core/users/${user.id}`;

  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar
        alt=""
        size={32}
        user={user}
        {...sharedItemPart(href, "avatar")}
      />
      <div className="flex min-w-0 flex-col">
        {canView ? (
          <Link
            className="focus-visible:ring-ring/50 w-fit max-w-full truncate rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            to={href}
            {...sharedItemPart(href, "title")}
          >
            {user.name}
          </Link>
        ) : (
          <span className="truncate font-medium">{user.name}</span>
        )}
        <span className="text-muted-foreground truncate text-sm">
          @{user.nameCode}
        </span>
      </div>
    </div>
  );
};

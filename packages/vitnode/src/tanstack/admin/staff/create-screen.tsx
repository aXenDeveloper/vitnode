import { PageTitle } from "@/components/ui/page-title";
import { CreateStaffFormContent } from "@/views/admin/views/core/staff/create/create-staff-form-content";
import { staffEditHref } from "@/views/admin/views/core/staff/staff-model";
import { searchAdminUsersInBrowser } from "@/views/admin/views/core/users/list/users-query";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminStaffCreateRouteData } from "./create-route";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_STAFF_CREATE_NAMESPACES } from "./create-route";
import { useStaffCreateCallback } from "./query";

export interface AdminStaffCreateRouteProps extends AdminStaffCreateRouteData {
  /** Where a created entry is opened. The host navigates; the package decides. */
  navigate: (href: string) => Promise<void> | void;
}

export const AdminStaffCreateRouteContent = ({
  backHref,
  backLabel,
  description,
  navigate,
  title,
  type,
}: AdminStaffCreateRouteProps) => {
  const onCreate = useStaffCreateCallback();

  return (
    <RouteMessages namespaces={ADMIN_STAFF_CREATE_NAMESPACES}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <PageTitle
          back={{ href: backHref, label: backLabel }}
          className="mb-0"
          desc={description}
          h1={title}
        />
        <CreateStaffFormContent
          onCreate={onCreate}
          onCreated={id => {
            void navigate(staffEditHref(type, id));
          }}
          searchRoles={searchAdminRolesInBrowser}
          searchUsers={searchAdminUsersInBrowser}
          type={type}
        />
      </div>
    </RouteMessages>
  );
};

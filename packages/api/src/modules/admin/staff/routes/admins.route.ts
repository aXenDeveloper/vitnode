import { buildRoute } from "@/builders";
import { core_admin_permissions } from "@/database/admins";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  listStaff,
  staffListRequest,
  staffListResponses,
} from "../lib/list-staff";

export const listAdminsStaffAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.staff_admins.canView,
  route: {
    method: "get",
    description: "Get list of administrators staff (Admin only)",
    path: "/admins",
    request: staffListRequest,
    responses: staffListResponses("List of administrators staff"),
  },
  handler: async c =>
    c.json(await listStaff(c, core_admin_permissions, c.req.valid("query"))),
});

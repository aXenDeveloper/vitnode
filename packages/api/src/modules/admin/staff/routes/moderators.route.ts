import { buildRoute } from "@/builders";
import { core_moderators_permissions } from "@/database/moderators";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  listStaff,
  staffListRequest,
  staffListResponses,
} from "../lib/list-staff";

export const listModeratorsStaffAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.staff_moderators.canView,
  route: {
    method: "get",
    description: "Get list of moderators staff (Admin only)",
    path: "/moderators",
    request: staffListRequest,
    responses: staffListResponses("List of moderators staff"),
  },
  handler: async c =>
    c.json(
      await listStaff(c, core_moderators_permissions, c.req.valid("query")),
    ),
});

import type { Context } from "hono";

import { getStaffFlags } from "./check-staff-permission";

/**
 * Whether the site is read-only (`readOnly` in the API config) for whoever
 * sent this request. Never for an AdminCP session or an admin; moderators and
 * guests are like any other visitor. Server-only.
 */
export const isReadOnlyForViewer = async (c: Context): Promise<boolean> => {
  if (!c.get("core")?.readOnly || c.get("admin")) return false;
  const user = c.get("user");

  return !user || !(await getStaffFlags(c, user)).isAdmin;
};

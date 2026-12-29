import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

/** Claim links use a browser fragment so no secret is present in server URLs. */
export const routes = definePluginRoutes([
  page("/invite", {
    component: lazy(() => import("./pages/accept")),
    messages: ["@vitnode/invitations.claim"],
  }),
  page("/admin/invitations", {
    area: "admin",
    component: lazy(() => import("./pages/manage")),
    messages: ["@vitnode/invitations.admin.manage"],
  }),
]);

import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
import { RoutePendingSkeleton } from "@vitnode/core/tanstack/pending";

export const routes = definePluginRoutes([
  page("/achievements", {
    component: lazy(() => import("./pages/collection")),
    messages: ["@vitnode/achievements"],
    requires: "authenticated",
    pendingComponent: RoutePendingSkeleton,
  }),
  page("/admin/achievements", {
    area: "admin",
    component: lazy(() => import("./pages/manage")),
    messages: ["@vitnode/achievements.admin.manage"],
    pendingComponent: RoutePendingSkeleton,
  }),
]);

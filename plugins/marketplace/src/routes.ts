import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
import { FeedPendingSkeleton } from "@vitnode/core/tanstack/pending";
export const routes = definePluginRoutes([
  page("/marketplace", {
    component: lazy(() => import("./pages/directory")),
    messages: ["@vitnode/marketplace.ui"],
    pendingComponent: FeedPendingSkeleton,
  }),
  page("/marketplace/seller/:id", {
    component: lazy(() => import("./pages/profile")),
    messages: ["@vitnode/marketplace.ui"],
    pendingComponent: FeedPendingSkeleton,
  }),
  page("/marketplace/dashboard", {
    component: lazy(() => import("./pages/dashboard")),
    messages: ["@vitnode/marketplace.ui"],
    pendingComponent: FeedPendingSkeleton,
    requires: "authenticated",
  }),
  page("/marketplace/purchases", {
    component: lazy(() => import("./pages/purchases")),
    messages: ["@vitnode/marketplace.ui"],
    pendingComponent: FeedPendingSkeleton,
    requires: "authenticated",
  }),
  page("/admin/marketplace", {
    component: lazy(() => import("./pages/review")),
    messages: ["@vitnode/marketplace.ui", "@vitnode/marketplace.admin.nav"],
    pendingComponent: FeedPendingSkeleton,
    area: "admin",
  }),
  page("/admin/marketplace/finance", {
    component: lazy(() => import("./pages/settlements")),
    messages: ["@vitnode/marketplace.ui", "@vitnode/marketplace.admin.nav"],
    pendingComponent: FeedPendingSkeleton,
    area: "admin",
  }),
]);

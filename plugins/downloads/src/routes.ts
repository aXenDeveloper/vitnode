import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
import { FeedPendingSkeleton } from "@vitnode/core/tanstack/pending";

// Catalog responses include the viewer's grants. Never share them between visitors.
export const routes = definePluginRoutes([
  page("/downloads", {
    component: lazy(() => import("./pages/catalog")),
    messages: ["@vitnode/downloads.ui"],
    pendingComponent: FeedPendingSkeleton,
  }),
  page("/downloads/library", {
    component: lazy(() => import("./pages/library")),
    messages: ["@vitnode/downloads.ui"],
    pendingComponent: FeedPendingSkeleton,
    requires: "authenticated",
  }),
  page("/downloads/resource/:id", {
    component: lazy(() => import("./pages/resource")),
    messages: ["@vitnode/downloads.ui"],
    pendingComponent: FeedPendingSkeleton,
  }),
  page("/admin/downloads", {
    area: "admin",
    component: lazy(() => import("./pages/admin")),
    messages: ["@vitnode/downloads.ui", "@vitnode/downloads.manage"],
    pendingComponent: FeedPendingSkeleton,
  }),
]);

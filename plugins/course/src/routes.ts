import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

import { adminCourseSearch } from "./admin/search";

/** Even the catalog depends on the viewer. Keep all Course HTML out of the public page cache. */
export const routes = definePluginRoutes([
  page("/courses", {
    component: lazy(() => import("./pages/catalog")),
    messages: ["@vitnode/course.learn"],
  }),
  page("/courses/me/enrolled", {
    component: lazy(() => import("./pages/enrolled")),
    messages: ["@vitnode/course.learn"],
    requires: "authenticated",
  }),
  page("/courses/:id", {
    component: lazy(() => import("./pages/course")),
    messages: ["@vitnode/course.learn"],
    preload: "assets",
  }),
  page("/courses/:id/learn/:itemId", {
    component: lazy(() => import("./pages/learn")),
    messages: ["@vitnode/course.learn"],
    preload: "assets",
    requires: "authenticated",
  }),
  page("/admin/courses", {
    area: "admin",
    search: adminCourseSearch,
    component: lazy(() => import("./pages/admin/index")),
    messages: ["@vitnode/course.admin", "@vitnode/course.learn"],
  }),
]);

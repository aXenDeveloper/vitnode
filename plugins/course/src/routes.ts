import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

import { adminCourseSearch } from "./admin/search";
import { catalogSearch } from "./catalog-search";

/** Even the catalog depends on the viewer. Keep all Course HTML out of the public page cache. */
export const routes = definePluginRoutes([
  page("/courses", {
    search: catalogSearch,
    component: lazy(() => import("./pages/catalog")),
    messages: [
      "@vitnode/course.learn",
      "@vitnode/course.media",
      "@vitnode/course.math",
      "@vitnode/course.discover",
      "@vitnode/course.metadata",
    ],
  }),
  page("/courses/me/enrolled", {
    search: catalogSearch,
    component: lazy(() => import("./pages/enrolled")),
    messages: [
      "@vitnode/course.learn",
      "@vitnode/course.media",
      "@vitnode/course.math",
      "@vitnode/course.discover",
      "@vitnode/course.metadata",
    ],
    requires: "authenticated",
  }),
  page("/courses/:id", {
    component: lazy(() => import("./pages/course")),
    messages: [
      "@vitnode/course.learn",
      "@vitnode/course.media",
      "@vitnode/course.math",
      "@vitnode/course.discover",
      "@vitnode/course.metadata",
    ],
    preload: "assets",
  }),
  page("/courses/:id/learn/:itemId", {
    component: lazy(() => import("./pages/learn")),
    messages: [
      "@vitnode/course.learn",
      "@vitnode/course.media",
      "@vitnode/course.math",
      "@vitnode/course.discover",
      "@vitnode/course.metadata",
    ],
    preload: "assets",
    requires: "authenticated",
  }),
  page("/courses/me/teaching", {
    search: adminCourseSearch,
    component: lazy(() => import("./pages/admin/teaching")),
    requires: "authenticated",
    messages: [
      "@vitnode/course.admin.builder",
      "@vitnode/course.admin.nav",
      "@vitnode/course.instructors",
      "@vitnode/course.learn",
      "@vitnode/course.media",
      "@vitnode/course.math",
      "@vitnode/course.discover",
      "@vitnode/course.metadata",
    ],
  }),
  page("/admin/courses", {
    area: "admin",
    search: adminCourseSearch,
    component: lazy(() => import("./pages/admin/index")),
    messages: [
      "@vitnode/course.admin.builder",
      "@vitnode/course.admin.nav",
      "@vitnode/course.instructors",
      "@vitnode/course.learn",
      "@vitnode/course.media",
      "@vitnode/course.math",
      "@vitnode/course.discover",
      "@vitnode/course.metadata",
    ],
  }),
]);

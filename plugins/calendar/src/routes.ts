import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

export const routes = definePluginRoutes([
  page("/calendar", {
    component: lazy(() => import("./calendar-page")),
    messages: ["@vitnode/calendar"],
  }),
]);

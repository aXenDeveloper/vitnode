import {
  definePluginRoutes,
  index,
  layout,
  lazy,
  page,
} from "@vitnode/core/routing";
import {
  FormPendingSkeleton,
  RoutePendingSkeleton,
} from "@vitnode/core/tanstack/pending";

import { restrictionsSearch } from "./admin/restrictions-search";
import {
  ConversationPendingSkeleton,
  MessengerPendingSkeleton,
  PanePendingSkeleton,
  SettingsPendingSkeleton,
} from "./pages/messenger/skeletons";

// Private pages: never cached, never indexed. Everyone else gets the same 404.
export const routes = definePluginRoutes([
  layout("/chats", {
    component: lazy(() => import("./pages/chats-layout")),
    // Any of these can be on screen beside the list, which stays between pages.
    messages: [
      "@vitnode/chats.ai",
      "@vitnode/chats.composer",
      "@vitnode/chats.errors",
      "@vitnode/chats.group",
      "@vitnode/chats.inbox",
      "@vitnode/chats.pages",
      "@vitnode/chats.settings",
      "@vitnode/chats.thread",
    ],
    pendingComponent: MessengerPendingSkeleton,
    requires: "authenticated",
    children: [
      index({
        component: lazy(() => import("./pages/inbox-page")),
        pendingComponent: PanePendingSkeleton,
      }),
      page("requests", {
        component: lazy(() => import("./pages/requests-page")),
        pendingComponent: PanePendingSkeleton,
      }),
      page("archived", {
        component: lazy(() => import("./pages/archived-page")),
        pendingComponent: PanePendingSkeleton,
      }),
      page("settings", {
        component: lazy(() => import("./pages/settings-page")),
        pendingComponent: SettingsPendingSkeleton,
      }),
      page(":conversationId", {
        component: lazy(() => import("./pages/conversation-page")),
        pendingComponent: ConversationPendingSkeleton,
      }),
    ],
  }),

  page("/admin/chats", {
    area: "admin",
    component: lazy(() => import("./pages/admin/settings-page")),
    messages: ["@vitnode/chats.admin.settings"],
    pendingComponent: FormPendingSkeleton,
  }),
  page("/admin/chats/restrictions", {
    area: "admin",
    component: lazy(() => import("./pages/admin/restrictions-page")),
    messages: ["@vitnode/chats.admin.restrictions", "@vitnode/chats.errors"],
    pendingComponent: RoutePendingSkeleton,
    search: restrictionsSearch,
  }),
]);

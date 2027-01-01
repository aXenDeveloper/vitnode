import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
import {
  FeedPendingSkeleton,
  FormPendingSkeleton,
  RoutePendingSkeleton,
  TablePendingSkeleton,
} from "@vitnode/core/tanstack/pending";

import {
  forumSearch,
  pendingSearch,
  topicNewSearch,
  topicSearch,
} from "./pages/forum-links";
import {
  ForumPendingSkeleton,
  ForumsPendingSkeleton,
} from "./pages/forum-skeletons";
import { prefixesSearch } from "./pages/prefixes/prefixes-search";

/**
 * Public reads render the same for everybody - anything that depends on who is
 * looking (edit links, composers) loads in the browser - so their HTML is
 * reused briefly. Every write invalidates it through the Content Engine.
 */
const PUBLIC_CACHE = { maxAge: 60, staleWhileRevalidate: 30 };

// Static pages sit two segments deep under segments no slug can take
// (`create`, `me`), so a forum called "Pending" or a topic called "New" keeps
// its own address.
export const routes = definePluginRoutes([
  page("/forum", {
    cache: PUBLIC_CACHE,
    component: lazy(() => import("./pages/forums-page")),
    // The feed cards' points, reactions and view counts.
    messages: [
      "@vitnode/forum.forums",
      "core.reactions",
      "core.tags",
      "core.views",
    ],
    pendingComponent: ForumsPendingSkeleton,
    search: forumSearch,
  }),

  page("/forum/me/pending", {
    component: lazy(() => import("./pages/pending-page")),
    messages: ["@vitnode/forum.forums", "@vitnode/forum.pending"],
    pendingComponent: FeedPendingSkeleton,
    requires: "authenticated",
    search: pendingSearch,
  }),

  page("/forum/:slug", {
    cache: PUBLIC_CACHE,
    component: lazy(() => import("./pages/forum-page")),
    // The feed cards' points, reactions and view counts.
    messages: [
      "@vitnode/forum.forums",
      "@vitnode/forum.topics",
      "core.reactions",
      "core.tags",
      "core.views",
    ],
    pendingComponent: ForumPendingSkeleton,
    search: forumSearch,
  }),

  page("/forum/create/topic", {
    component: lazy(() => import("./pages/topic-new-page")),
    messages: [
      "@vitnode/forum.forums",
      "@vitnode/forum.topics",
      "@vitnode/forum.polls",
      "core.tags",
    ],
    pendingComponent: FormPendingSkeleton,
    requires: "authenticated",
    search: topicNewSearch,
  }),

  page("/forum/topics/:id/edit", {
    component: lazy(() => import("./pages/topic-edit-page")),
    messages: [
      "@vitnode/forum.forums",
      "@vitnode/forum.topics",
      "@vitnode/forum.polls",
      "core.tags",
    ],
    pendingComponent: FormPendingSkeleton,
  }),

  page("/forum/topics/:slug", {
    cache: PUBLIC_CACHE,
    preload: "assets",
    component: lazy(() => import("./pages/topic-page")),
    messages: [
      "@vitnode/forum.forums",
      "@vitnode/forum.topics",
      "@vitnode/forum.polls",
      "core.comments",
      "core.follow",
      "core.reactions",
      "core.tags",
      "core.views",
    ],
    pendingComponent: RoutePendingSkeleton,
    search: topicSearch,
  }),

  page("/forum/comments/:slug", {
    component: lazy(() => import("./pages/comment-redirect-page")),
    messages: ["@vitnode/forum.comments"],
    pendingComponent: RoutePendingSkeleton,
  }),

  page("/admin/forum/prefixes", {
    area: "admin",
    component: lazy(() => import("./pages/prefixes/prefixes-page")),
    messages: ["@vitnode/forum.admin.prefixes", "core.global"],
    pendingComponent: TablePendingSkeleton,
    search: prefixesSearch,
  }),
]);

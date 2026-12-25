import { defineRoutes, index, layout, lazy, page } from "./routing";
import {
  normalizeAiHistoryRouteSearch,
  normalizeAiOverviewSearch,
} from "./tanstack/admin/ai/route-search";
import { normalizeAnalyticsSearch } from "./tanstack/admin/analytics/route-search";
import { contentListRouteSearch } from "./tanstack/admin/content/route-search";
import { normalizeCronRouteSearch } from "./tanstack/admin/cron/route-search";
import {
  DebugAiPending,
  DebugCachePending,
  DebugCronPending,
  DebugDeletionsPending,
  DebugLayoutPending,
  DebugLogsPending,
  DebugOverviewPending,
  DebugPluginsPending,
  DebugQueuePending,
  DebugSearchPending,
  DebugServicesPending,
  DebugVitnodePending,
} from "./tanstack/admin/debug/pending";
import {
  normalizeDebugDeletionsSearch,
  normalizeDebugLogsSearch,
} from "./tanstack/admin/debug/route-search";
import { normalizeAdminFilesRouteSearch } from "./tanstack/admin/files/route-search";
import { ADMIN_LEGAL_NAMESPACES } from "./tanstack/admin/legal/namespaces";
import { normalizeAdminLegalVersionsSearch } from "./tanstack/admin/legal/route-search";
import {
  ADMIN_AI_NAMESPACES,
  ADMIN_ANALYTICS_NAMESPACES,
  ADMIN_DEBUG_NAMESPACES,
  ADMIN_FILES_NAMESPACES,
  ADMIN_GENERAL_NAMESPACES,
  ADMIN_NAVIGATION_NAMESPACES,
  ADMIN_NOTIFICATIONS_NAMESPACES,
  ADMIN_PLUGINS_NAMESPACES,
  ADMIN_PROFILE_FIELDS_NAMESPACES,
  ADMIN_REACTIONS_NAMESPACES,
  ADMIN_REPORT_REASONS_NAMESPACES,
  ADMIN_ROLES_NAMESPACES,
  ADMIN_STAFF_CREATE_NAMESPACES,
  ADMIN_STAFF_EDIT_NAMESPACES,
  ADMIN_STAFF_LOGS_NAMESPACES,
  ADMIN_STAFF_NAMESPACES,
  ADMIN_TAGS_NAMESPACES,
  ADMIN_USER_NAMESPACES,
  ADMIN_USERS_NAMESPACES,
  ADMIN_WARNINGS_NAMESPACES,
  ADMIN_WORD_FILTER_NAMESPACES,
} from "./tanstack/admin/namespaces";
import { normalizeQueueRouteSearch } from "./tanstack/admin/queue/route-search";
import { normalizeRoleGrantsRouteSearch } from "./tanstack/admin/roles/grants-route-search";
import { normalizeRolesRouteSearch } from "./tanstack/admin/roles/route-search";
import { normalizeSearchIndexRouteSearch } from "./tanstack/admin/search-index/route-search";
import { ADMIN_SIGN_IN_NAMESPACES } from "./tanstack/admin/sign-in-route";
import { normalizeAdminSignInSearch } from "./tanstack/admin/sign-in-search";
import { normalizeStaffRouteSearch } from "./tanstack/admin/staff/route-search";
import { normalizeTagsRouteSearch } from "./tanstack/admin/tags/route-search";
import { ADMIN_TWO_FACTOR_SETUP_NAMESPACES } from "./tanstack/admin/two-factor/route";
import { normalizeUsersRouteSearch } from "./tanstack/admin/users/route-search";
import { normalizeWordFilterRouteSearch } from "./tanstack/admin/word-filter/route-search";
import {
  LOGIN_NAMESPACES,
  REGISTER_NAMESPACES,
  SSO_CALLBACK_NAMESPACES,
} from "./tanstack/auth/namespaces";
import {
  AdminSignInPendingSkeleton,
  LoginPendingSkeleton,
  PasswordResetPendingSkeleton,
  RegisterPendingSkeleton,
  SsoPendingSkeleton,
  TwoFactorSetupPendingSkeleton,
  VerifyEmailPendingSkeleton,
} from "./tanstack/auth/pending";
import {
  normalizePasswordResetSearch,
  PASSWORD_RESET_BASE_NAMESPACES,
} from "./tanstack/auth/recovery";
import {
  normalizeLoginSearch,
  normalizeSsoCallbackSearch,
} from "./tanstack/auth/route-search";
import {
  normalizeVerifyEmailSearch,
  VERIFY_EMAIL_NAMESPACES,
} from "./tanstack/auth/verify-email";
import {
  MY_FILES_NAMESPACES,
  normalizeMyFilesRouteSearch,
} from "./tanstack/files/route-search";
import { LEGAL_NAMESPACES } from "./tanstack/legal/namespaces";
import { TermsAcceptPendingSkeleton } from "./tanstack/legal/pending";
import {
  normalizeLegalChangesSearch,
  normalizeTermsAcceptSearch,
} from "./tanstack/legal/route-search";
import { normalizeModcpApprovalsSearch } from "./tanstack/moderation/approvals-route-search";
import { MODCP_NAMESPACES } from "./tanstack/moderation/namespaces";
import { normalizeModcpReportsSearch } from "./tanstack/moderation/route-search";
import { normalizeModcpWarningsSearch } from "./tanstack/moderation/warnings-route-search";
import {
  CardsPendingSkeleton,
  DiscoverPendingSkeleton,
  FeedPendingSkeleton,
  FormPendingSkeleton,
  ProfilePendingSkeleton,
  SearchPendingSkeleton,
  TablePendingSkeleton,
} from "./tanstack/pending";
import {
  normalizeProfileSearch,
  PROFILE_NAMESPACES,
} from "./tanstack/profile/route-search";
import {
  DISCOVER_NAMESPACES,
  SEARCH_NAMESPACES,
} from "./tanstack/search/namespaces";
import { normalizeSearchRouteSearch } from "./tanstack/search/route-search";
import {
  normalizeStandingSearch,
  STANDING_NAMESPACES,
} from "./tanstack/settings-standing/route-search";
import {
  MEMBERSHIPS_NAMESPACES,
  SETTINGS_NAMESPACES,
} from "./tanstack/settings/route";
import { normalizeSsoSettingsSearch } from "./tanstack/sso-connections/route-search";
import { TWO_FACTOR_SETUP_NAMESPACES } from "./tanstack/two-factor/route";
import { normalizeActivitySearch } from "./views/activity-logs/activity-search";

/**
 * Every URL `@vitnode/core` owns, as the same kind of declaration a plugin
 * writes in its own `src/routes.tsx`.
 *
 * Browser-safe data and nothing else: a path, a shell, a guard, the skeleton to
 * draw while it loads, and one `lazy(() => import(...))` per screen. That is
 * what lets the build read this file in Node - it is imported by the Vite plugin
 * while the config is loading - and what keeps every page in a chunk of its own.
 *
 * A `pendingComponent` is the one thing imported outright: a router draws it
 * before the page's own chunk has arrived, so there is nothing to wait for it
 * and TanStack Router never code-splits one.
 *
 * Core is not a configured plugin, so nothing in an app's `vitnode.config.ts`
 * puts this tree in the registry; VitNode prepends it. See `CORE_PLUGIN_ID` in
 * `framework/plugin-routes`.
 */
export const routes = defineRoutes([
  page("/discover", {
    component: lazy(() => import("./pages/discover")),
    messages: DISCOVER_NAMESPACES,
    pendingComponent: DiscoverPendingSkeleton,
  }),

  page("/search", {
    component: lazy(() => import("./pages/search")),
    messages: SEARCH_NAMESPACES,
    pendingComponent: SearchPendingSkeleton,
    search: normalizeSearchRouteSearch,
  }),

  page("/users/:nameCode", {
    component: lazy(() => import("./pages/users/profile")),
    messages: PROFILE_NAMESPACES,
    pendingComponent: ProfilePendingSkeleton,
    preload: "assets",
    search: normalizeProfileSearch,
  }),

  page("/login", {
    component: lazy(() => import("./pages/login/index")),
    messages: LOGIN_NAMESPACES,
    pendingComponent: LoginPendingSkeleton,
    requires: "guest",
    search: normalizeLoginSearch,
  }),

  page("/register", {
    component: lazy(() => import("./pages/register")),
    messages: REGISTER_NAMESPACES,
    pendingComponent: RegisterPendingSkeleton,
    requires: "guest",
  }),

  page("/login/reset-password", {
    component: lazy(() => import("./pages/login/reset-password")),
    messages: PASSWORD_RESET_BASE_NAMESPACES,
    pendingComponent: PasswordResetPendingSkeleton,
    search: normalizePasswordResetSearch,
  }),

  page("/login/verify-email", {
    component: lazy(() => import("./pages/login/verify-email")),
    messages: VERIFY_EMAIL_NAMESPACES,
    pendingComponent: VerifyEmailPendingSkeleton,
    search: normalizeVerifyEmailSearch,
  }),

  page("/login/sso/:providerId", {
    component: lazy(() => import("./pages/login/sso")),
    messages: SSO_CALLBACK_NAMESPACES,
    pendingComponent: SsoPendingSkeleton,
    search: normalizeSsoCallbackSearch,
  }),

  page("/terms", {
    component: lazy(() => import("./pages/legal/terms")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/terms/versions/:version", {
    component: lazy(() => import("./pages/legal/terms-version")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/terms/versions/:version/changes", {
    component: lazy(() => import("./pages/legal/terms-changes")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
    search: normalizeLegalChangesSearch,
  }),

  page("/privacy", {
    component: lazy(() => import("./pages/legal/privacy")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/privacy/versions/:version", {
    component: lazy(() => import("./pages/legal/privacy-version")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/privacy/versions/:version/changes", {
    component: lazy(() => import("./pages/legal/privacy-changes")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
    search: normalizeLegalChangesSearch,
  }),

  // No site chrome: the member can only accept or sign out here.
  page("/terms/accept", {
    area: "blank",
    component: lazy(() => import("./pages/legal/terms-accept")),
    messages: LEGAL_NAMESPACES,
    pendingComponent: TermsAcceptPendingSkeleton,
    requires: "authenticated",
    search: normalizeTermsAcceptSearch,
  }),

  // No site chrome: the member can only set it up or sign out here.
  page("/two-factor/setup", {
    area: "blank",
    component: lazy(() => import("./pages/two-factor-setup")),
    messages: TWO_FACTOR_SETUP_NAMESPACES,
    pendingComponent: TwoFactorSetupPendingSkeleton,
    requires: "authenticated",
    search: normalizeTermsAcceptSearch,
  }),

  layout("/settings", {
    component: lazy(() => import("./pages/settings/layout")),
    // Declared rather than loaded inside `load`, because this frame's crumb
    // renders these strings and a breadcrumb is drawn outside the page - so the
    // runtime has to know the namespaces to wrap it in them.
    messages: SETTINGS_NAMESPACES,
    pendingComponent: () => (
      <FormPendingSkeleton className="container mx-auto" />
    ),
    requires: "authenticated",
    children: [
      index({
        component: lazy(() => import("./pages/settings/index")),
        pendingComponent: FormPendingSkeleton,
      }),

      page("security", {
        component: lazy(() => import("./pages/settings/security")),
        pendingComponent: FormPendingSkeleton,
      }),

      page("notifications", {
        component: lazy(() => import("./pages/settings/notifications")),
        pendingComponent: FormPendingSkeleton,
      }),

      page("devices", {
        component: lazy(() => import("./pages/settings/devices")),
        pendingComponent: () => <FeedPendingSkeleton rows={4} />,
      }),

      page("sso", {
        component: lazy(() => import("./pages/settings/sso")),
        pendingComponent: FormPendingSkeleton,
        search: normalizeSsoSettingsSearch,
      }),

      page("ai", {
        component: lazy(() => import("./pages/settings/ai")),
        pendingComponent: () => <FeedPendingSkeleton rows={4} />,
      }),

      page("privacy", {
        component: lazy(() => import("./pages/settings/privacy")),
        pendingComponent: FormPendingSkeleton,
      }),

      page("memberships", {
        component: lazy(() => import("./pages/settings/memberships")),
        messages: MEMBERSHIPS_NAMESPACES,
        pendingComponent: () => <FeedPendingSkeleton rows={3} />,
      }),

      page("standing", {
        component: lazy(() => import("./pages/settings/standing")),
        messages: STANDING_NAMESPACES,
        pendingComponent: () => <FeedPendingSkeleton rows={3} />,
        search: normalizeStandingSearch,
      }),
    ],
  }),

  layout("/modcp", {
    component: lazy(() => import("./pages/modcp/layout")),
    messages: MODCP_NAMESPACES,
    pendingComponent: () => (
      <TablePendingSkeleton className="container mx-auto" />
    ),
    requires: "authenticated",
    children: [
      index({
        component: lazy(() => import("./pages/modcp/index")),
      }),

      page("reports", {
        component: lazy(() => import("./pages/modcp/reports")),
        pendingComponent: TablePendingSkeleton,
        search: normalizeModcpReportsSearch,
      }),

      page("reports/:id", {
        component: lazy(() => import("./pages/modcp/report")),
        pendingComponent: () => <FeedPendingSkeleton rows={4} />,
      }),

      page("approvals", {
        component: lazy(() => import("./pages/modcp/approvals")),
        pendingComponent: () => <FeedPendingSkeleton rows={5} />,
        search: normalizeModcpApprovalsSearch,
      }),

      page("approvals/:id", {
        component: lazy(() => import("./pages/modcp/approval")),
        pendingComponent: () => <FeedPendingSkeleton rows={4} />,
      }),

      page("warnings", {
        component: lazy(() => import("./pages/modcp/warnings")),
        pendingComponent: () => <FeedPendingSkeleton rows={5} />,
        search: normalizeModcpWarningsSearch,
      }),
    ],
  }),

  page("/files", {
    component: lazy(() => import("./pages/files")),
    messages: MY_FILES_NAMESPACES,
    pendingComponent: () => (
      <TablePendingSkeleton className="container mx-auto" />
    ),
    requires: "authenticated",
    search: normalizeMyFilesRouteSearch,
  }),
  page("/admin", {
    area: "blank",
    component: lazy(() => import("./pages/admin/sign-in")),
    messages: ADMIN_SIGN_IN_NAMESPACES,
    pendingComponent: AdminSignInPendingSkeleton,
    requires: "admin-guest",
    search: normalizeAdminSignInSearch,
  }),

  // Outside the shell, which an admin cannot enter before it is set up. Its
  // loader checks the AdminCP session.
  page("/admin/two-factor", {
    area: "blank",
    component: lazy(() => import("./pages/admin/two-factor")),
    messages: ADMIN_TWO_FACTOR_SETUP_NAMESPACES,
    pendingComponent: TwoFactorSetupPendingSkeleton,
    search: normalizeAdminSignInSearch,
  }),

  page("/admin/core/ai", {
    area: "admin",
    component: lazy(() => import("./pages/admin/ai/index")),
    messages: ADMIN_AI_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAiOverviewSearch,
  }),

  page("/admin/core/ai/actions", {
    area: "admin",
    component: lazy(() => import("./pages/admin/ai/actions")),
    messages: ADMIN_AI_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
  }),

  page("/admin/core/analytics", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/index")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("overview"),
  }),

  page("/admin/core/analytics/overview", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/overview")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("overview"),
  }),

  page("/admin/core/analytics/members", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/members")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("members"),
  }),

  page("/admin/core/analytics/retention", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/retention")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("retention"),
  }),

  page("/admin/core/analytics/content", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/content")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("content"),
  }),

  page("/admin/core/analytics/forum", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/forum")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("forum"),
  }),

  page("/admin/core/analytics/moderation", {
    area: "admin",
    component: lazy(() => import("./pages/admin/analytics/moderation")),
    messages: ADMIN_ANALYTICS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
    search: normalizeAnalyticsSearch("moderation"),
  }),

  layout("/admin/core/debug", {
    area: "admin",
    component: lazy(() => import("./pages/admin/debug/layout")),
    messages: ADMIN_DEBUG_NAMESPACES,
    pendingComponent: DebugLayoutPending,
    children: [
      index({
        component: lazy(() => import("./pages/admin/debug/index")),
        pendingComponent: DebugOverviewPending,
      }),
      page("vitnode", {
        component: lazy(() => import("./pages/admin/debug/vitnode")),
        pendingComponent: DebugVitnodePending,
      }),
      page("plugins", {
        component: lazy(() => import("./pages/admin/debug/plugins")),
        pendingComponent: DebugPluginsPending,
      }),
      page("cron", {
        component: lazy(() => import("./pages/admin/debug/cron")),
        pendingComponent: DebugCronPending,
        search: normalizeCronRouteSearch,
      }),
      page("cache", {
        component: lazy(() => import("./pages/admin/debug/cache")),
        pendingComponent: DebugCachePending,
      }),
      page("search", {
        component: lazy(() => import("./pages/admin/debug/search")),
        pendingComponent: DebugSearchPending,
        search: normalizeSearchIndexRouteSearch,
      }),
      page("services", {
        component: lazy(() => import("./pages/admin/debug/services")),
        pendingComponent: DebugServicesPending,
      }),
      page("logs", {
        component: lazy(() => import("./pages/admin/debug/logs")),
        pendingComponent: DebugLogsPending,
        search: normalizeDebugLogsSearch,
      }),
      page("queue", {
        component: lazy(() => import("./pages/admin/debug/queue")),
        pendingComponent: DebugQueuePending,
        search: normalizeQueueRouteSearch,
      }),
      page("deletions", {
        component: lazy(() => import("./pages/admin/debug/deletions")),
        pendingComponent: DebugDeletionsPending,
        search: normalizeDebugDeletionsSearch,
      }),
      page("ai", {
        component: lazy(() => import("./pages/admin/debug/ai")),
        pendingComponent: DebugAiPending,
        search: normalizeAiHistoryRouteSearch,
      }),
    ],
  }),

  layout("/admin/core/system/legal", {
    area: "admin",
    component: lazy(() => import("./pages/admin/system/legal/layout")),
    messages: ADMIN_LEGAL_NAMESPACES,
    children: [
      index({
        component: lazy(() => import("./pages/admin/system/legal/index")),
        pendingComponent: TablePendingSkeleton,
        search: normalizeAdminLegalVersionsSearch,
      }),
      page("privacy", {
        component: lazy(() => import("./pages/admin/system/legal/privacy")),
        pendingComponent: TablePendingSkeleton,
        search: normalizeAdminLegalVersionsSearch,
      }),
    ],
  }),

  page("/admin/core/system/legal/:kind/edit", {
    area: "admin",
    component: lazy(() => import("./pages/admin/system/legal/edit")),
    messages: ADMIN_LEGAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/system/general", {
    area: "admin",
    component: lazy(() => import("./pages/admin/system/general")),
    messages: ADMIN_GENERAL_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/system/navigation", {
    area: "admin",
    component: lazy(() => import("./pages/admin/system/navigation")),
    messages: ADMIN_NAVIGATION_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/system/files", {
    area: "admin",
    component: lazy(() => import("./pages/admin/system/files")),
    messages: ADMIN_FILES_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeAdminFilesRouteSearch,
  }),

  page("/admin/core/system/plugins", {
    area: "admin",
    component: lazy(() => import("./pages/admin/system/plugins")),
    messages: ADMIN_PLUGINS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
  }),

  page("/admin/core/moderation/report-reasons", {
    area: "admin",
    component: lazy(() => import("./pages/admin/moderation/report-reasons")),
    messages: ADMIN_REPORT_REASONS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
  }),

  page("/admin/core/content/tags", {
    area: "admin",
    component: lazy(() => import("./pages/admin/content/tags")),
    messages: ADMIN_TAGS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeTagsRouteSearch,
  }),

  page("/admin/core/moderation/word-filter", {
    area: "admin",
    component: lazy(() => import("./pages/admin/moderation/word-filter")),
    messages: ADMIN_WORD_FILTER_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeWordFilterRouteSearch,
  }),

  layout("/admin/core/moderation/warnings", {
    area: "admin",
    component: lazy(() => import("./pages/admin/moderation/warnings/layout")),
    messages: ADMIN_WARNINGS_NAMESPACES,
    children: [
      index({
        component: lazy(
          () => import("./pages/admin/moderation/warnings/index"),
        ),
        pendingComponent: TablePendingSkeleton,
      }),
      page("actions", {
        component: lazy(
          () => import("./pages/admin/moderation/warnings/actions"),
        ),
        pendingComponent: TablePendingSkeleton,
      }),
    ],
  }),

  page("/admin/core/users", {
    area: "admin",
    component: lazy(() => import("./pages/admin/users/index")),
    messages: ADMIN_USERS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeUsersRouteSearch,
  }),

  page("/admin/core/users/profile-fields", {
    area: "admin",
    component: lazy(() => import("./pages/admin/users/profile-fields")),
    messages: ADMIN_PROFILE_FIELDS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
  }),

  page("/admin/core/users/reactions", {
    area: "admin",
    component: lazy(() => import("./pages/admin/users/reactions")),
    messages: ADMIN_REACTIONS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
  }),

  layout("/admin/core/users/roles", {
    area: "admin",
    component: lazy(() => import("./pages/admin/users/roles/layout")),
    messages: ADMIN_ROLES_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    children: [
      index({
        component: lazy(() => import("./pages/admin/users/roles/index")),
        pendingComponent: TablePendingSkeleton,
        search: normalizeRolesRouteSearch,
      }),
      page("temporary", {
        component: lazy(() => import("./pages/admin/users/roles/temporary")),
        pendingComponent: TablePendingSkeleton,
        search: normalizeRoleGrantsRouteSearch,
      }),
      page("promotions", {
        component: lazy(() => import("./pages/admin/users/roles/promotions")),
        pendingComponent: TablePendingSkeleton,
      }),
    ],
  }),

  page("/admin/core/users/notifications", {
    area: "admin",
    component: lazy(() => import("./pages/admin/users/notifications")),
    messages: ADMIN_NOTIFICATIONS_NAMESPACES,
    pendingComponent: CardsPendingSkeleton,
  }),

  page("/admin/core/users/:id", {
    area: "admin",
    component: lazy(() => import("./pages/admin/users/user")),
    messages: ADMIN_USER_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/staff/admins", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/admins/index")),
    messages: ADMIN_STAFF_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeStaffRouteSearch,
  }),

  page("/admin/core/staff/admins/create", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/admins/create")),
    messages: ADMIN_STAFF_CREATE_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/staff/admins/edit/:id", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/admins/edit")),
    messages: ADMIN_STAFF_EDIT_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/staff/admins/logs", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/admins/logs")),
    messages: ADMIN_STAFF_LOGS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeActivitySearch,
  }),

  page("/admin/core/staff/moderators", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/moderators/index")),
    messages: ADMIN_STAFF_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeStaffRouteSearch,
  }),

  page("/admin/core/staff/moderators/create", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/moderators/create")),
    messages: ADMIN_STAFF_CREATE_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/staff/moderators/edit/:id", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/moderators/edit")),
    messages: ADMIN_STAFF_EDIT_NAMESPACES,
    pendingComponent: FormPendingSkeleton,
  }),

  page("/admin/core/staff/moderators/logs", {
    area: "admin",
    component: lazy(() => import("./pages/admin/staff/moderators/logs")),
    messages: ADMIN_STAFF_LOGS_NAMESPACES,
    pendingComponent: TablePendingSkeleton,
    search: normalizeActivitySearch,
  }),

  page("/admin/:section/*", {
    area: "admin",
    component: lazy(() => import("./pages/admin/content")),
    pendingComponent: TablePendingSkeleton,
    search: contentListRouteSearch,
  }),
]);

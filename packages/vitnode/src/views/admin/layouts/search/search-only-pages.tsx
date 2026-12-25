import type { StaffPermissionSet } from "@vitnode/api/lib/permission-staff";
import type { AdminStaffPermissionRef } from "@vitnode/api/lib/staff-permissions";

import {
  BugIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  CpuIcon,
  DatabaseIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  PlugIcon,
  PuzzlePieceIcon,
  RobotIcon,
  ScrollIcon,
  ShieldWarningIcon,
  UserMinusIcon,
} from "@phosphor-icons/react/ssr";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { staffPermissionArgs } from "@vitnode/api/lib/staff-permissions";

import type { AdminNavTranslator } from "@/views/admin/layouts/sidebar/nav/nav-model";

import type { AdminSearchNavItem } from "./flatten-nav";

import { buildSearchText } from "./flatten-nav";

export interface AdminSearchOnlyPage {
  href: string;
  icon: React.ReactNode;
  permission: AdminStaffPermissionRef;
  /** Key of `admin.global.search.pages.*` holding `desc` and `keywords`. */
  slug?: string;
  titleKey: string;
}

const { admin } = coreStaffPermissions;

const pageTitle = (slug: string) => `admin.global.search.pages.${slug}.title`;

/**
 * Screens the sidebar does not list - debug sections, logs, sub-pages - that
 * an admin still wants to reach by typing. Each one is gated on the same
 * permission its route checks.
 */
export const ADMIN_SEARCH_ONLY_PAGES: AdminSearchOnlyPage[] = [
  {
    href: "/admin/core/debug",
    icon: <BugIcon aria-hidden weight="duotone" />,
    permission: admin.debug.canView,
    slug: "debug",
    titleKey: "admin.global.nav.user_bar.debug",
  },
  {
    href: "/admin/core/debug/vitnode",
    icon: <CpuIcon aria-hidden weight="duotone" />,
    permission: admin.plugins.canView,
    slug: "debug_vitnode",
    titleKey: pageTitle("debug_vitnode"),
  },
  {
    href: "/admin/core/debug/plugins",
    icon: <PuzzlePieceIcon aria-hidden weight="duotone" />,
    permission: admin.plugins.canView,
    slug: "debug_plugins",
    titleKey: pageTitle("debug_plugins"),
  },
  {
    href: "/admin/core/debug/cron",
    icon: <ClockIcon aria-hidden weight="duotone" />,
    permission: admin.cron.canView,
    slug: "debug_cron",
    titleKey: "admin.global.nav.debug.cron",
  },
  {
    href: "/admin/core/debug/cache",
    icon: <DatabaseIcon aria-hidden weight="duotone" />,
    permission: admin.system.canView,
    slug: "debug_cache",
    titleKey: pageTitle("debug_cache"),
  },
  {
    href: "/admin/core/debug/search",
    icon: <MagnifyingGlassIcon aria-hidden weight="duotone" />,
    permission: admin.system.canView,
    slug: "debug_search",
    titleKey: "admin.global.nav.debug.search",
  },
  {
    href: "/admin/core/debug/services",
    icon: <PlugIcon aria-hidden weight="duotone" />,
    permission: admin.system.canView,
    slug: "debug_services",
    titleKey: pageTitle("debug_services"),
  },
  {
    href: "/admin/core/debug/logs",
    icon: <ScrollIcon aria-hidden weight="duotone" />,
    permission: admin.debug.canView,
    slug: "debug_logs",
    titleKey: pageTitle("debug_logs"),
  },
  {
    href: "/admin/core/debug/queue",
    icon: <ListChecksIcon aria-hidden />,
    permission: admin.queue.canView,
    slug: "debug_queue",
    titleKey: "admin.global.nav.debug.queue",
  },
  {
    href: "/admin/core/debug/deletions",
    icon: <UserMinusIcon aria-hidden weight="duotone" />,
    permission: admin.users.canView,
    slug: "debug_deletions",
    titleKey: pageTitle("debug_deletions"),
  },
  {
    href: "/admin/core/debug/ai",
    icon: <RobotIcon aria-hidden weight="duotone" />,
    permission: admin.ai.canView,
    slug: "debug_ai",
    titleKey: pageTitle("debug_ai"),
  },
  {
    href: "/admin/core/moderation/warnings/actions",
    icon: <ShieldWarningIcon aria-hidden weight="duotone" />,
    permission: admin.warning_settings.canView,
    slug: "warning_actions",
    titleKey: pageTitle("warning_actions"),
  },
  {
    href: "/admin/core/staff/admins/logs",
    icon: <ClockCounterClockwiseIcon aria-hidden />,
    permission: admin.activity_logs.canView,
    slug: "admin_logs",
    titleKey: pageTitle("admin_logs"),
  },
  {
    href: "/admin/core/staff/moderators/logs",
    icon: <ClockCounterClockwiseIcon aria-hidden />,
    permission: admin.activity_logs.canView,
    slug: "moderator_logs",
    titleKey: pageTitle("moderator_logs"),
  },
];

/**
 * Descriptions and synonyms for the sidebar's own core screens, keyed by href.
 * A plugin screen without an entry is still searchable by its title.
 */
export const ADMIN_SEARCH_PAGE_SLUGS: Record<string, string> = {
  "/admin/core": "dashboard",
  "/admin/core/ai": "ai_overview",
  "/admin/core/ai/actions": "ai_actions",
  "/admin/core/analytics/content": "analytics_content",
  "/admin/core/analytics/forum": "analytics_forum",
  "/admin/core/analytics/members": "analytics_members",
  "/admin/core/analytics/moderation": "analytics_moderation",
  "/admin/core/analytics/overview": "analytics_overview",
  "/admin/core/analytics/retention": "analytics_retention",
  "/admin/core/content/tags": "tags",
  "/admin/core/moderation/report-reasons": "report_reasons",
  "/admin/core/users/profile-fields": "profile_fields",
  "/admin/core/moderation/warnings": "warnings",
  "/admin/core/moderation/word-filter": "word_filter",
  "/admin/core/staff/admins": "admins",
  "/admin/core/staff/moderators": "moderators",
  "/admin/core/system/files": "files",
  "/admin/core/system/general": "general",
  "/admin/core/system/legal": "legal",
  "/admin/core/system/navigation": "navigation",
  "/admin/core/system/plugins": "plugins",
  "/admin/core/users": "users",
  "/admin/core/users/notifications": "notifications",
  "/admin/core/users/reactions": "reactions",
  "/admin/core/users/roles": "roles",
};

/** A key's string, or `undefined` when this language does not define it. */
export const optionalMessage = (
  t: AdminNavTranslator,
  key: string,
): string | undefined => (t.has(key) ? t(key) : undefined);

export const adminSearchPageDetails = (
  t: AdminNavTranslator,
  slug: string | undefined,
): Pick<AdminSearchNavItem, "description" | "keywordText"> => {
  if (!slug) return {};

  const description = optionalMessage(
    t,
    `admin.global.search.pages.${slug}.desc`,
  );
  const keywords = optionalMessage(
    t,
    `admin.global.search.pages.${slug}.keywords`,
  );

  return {
    description,
    keywordText: keywords ? keywords.toLowerCase() : undefined,
  };
};

export const adminSearchOnlyItems = ({
  pages = ADMIN_SEARCH_ONLY_PAGES,
  permissions,
  t,
}: {
  pages?: AdminSearchOnlyPage[];
  permissions: StaffPermissionSet;
  t: AdminNavTranslator;
}): AdminSearchNavItem[] => {
  const groupTitle = t("admin.global.nav.core");
  const debugTitle = t("admin.global.nav.user_bar.debug");

  return pages
    .filter(page =>
      hasStaffPermission(permissions, staffPermissionArgs(page.permission)),
    )
    .map(page => {
      const title = t(page.titleKey);
      const parentTitle = page.href.startsWith("/admin/core/debug/")
        ? debugTitle
        : undefined;
      const details = adminSearchPageDetails(t, page.slug);

      return {
        ...details,
        descriptionText: details.description?.toLowerCase(),
        groupTitle,
        href: page.href,
        icon: page.icon,
        parentTitle,
        searchText: buildSearchText([title, parentTitle, groupTitle]),
        title,
      };
    });
};

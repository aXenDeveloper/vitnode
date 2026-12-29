// The route manifest needs message keys before the admin loaders are imported.

export const ADMIN_STAFF_NAMESPACES = ["admin.staff", "core.global"] as const;

export const ADMIN_AI_NAMESPACES = [
  "admin.ai",
  "ai_actions",
  "core.global",
] as const;

export const ADMIN_DEBUG_NAMESPACES = [
  "admin.advanced.cron",
  "admin.advanced.queue",
  "admin.ai",
  "admin.debug",
  "admin.global.unstable",
  "admin.user.deletions",
  "admin.system.integrations",
  "admin.system.plugins",
  "admin.system.site_status",
  "ai_actions",
  "core.global",
  "core.search",
] as const;

export const ADMIN_FILES_NAMESPACES = [
  "admin.system.files",
  "core.global",
] as const;

export const ADMIN_GENERAL_NAMESPACES = [
  "admin.system.general",
  "admin.system.counter",
  "core.global",
] as const;

export const ADMIN_COOKIES_NAMESPACES = [
  "admin.system.cookies",
  "core.cookies",
  "core.global",
] as const;

export const ADMIN_NAVIGATION_NAMESPACES = [
  "admin.system.navigation",
  "admin.system.counter",
  "core.global",
] as const;

export const ADMIN_NOTIFICATIONS_NAMESPACES = [
  "admin.system.notifications",
  "core.global",
] as const;

export const ADMIN_PLUGINS_NAMESPACES = [
  "admin.global.unstable",
  "admin.system.plugins",
  "core.global",
] as const;

export const ADMIN_REACTIONS_NAMESPACES = [
  "admin.reactions",
  "core.global",
  "core.reactions",
] as const;

export const ADMIN_PROFILE_FIELDS_NAMESPACES = [
  "admin.profile_fields",
  "core.global",
  "core.profile_fields",
] as const;

export const ADMIN_REPORT_REASONS_NAMESPACES = [
  "admin.moderation.report_reasons",
  "core.global",
] as const;

export const ADMIN_ROLES_NAMESPACES = [
  "admin.global",
  "admin.role",
  "admin.role_automation",
  "ai_actions",
  "core.global",
] as const;

export const ADMIN_STAFF_CREATE_NAMESPACES = ADMIN_STAFF_NAMESPACES;

export const ADMIN_STAFF_EDIT_NAMESPACES = ADMIN_STAFF_NAMESPACES;

export const ADMIN_STAFF_LOGS_NAMESPACES = [
  "admin.staff",
  "core.activity_logs",
  "core.global",
] as const;

export const ADMIN_USER_NAMESPACES = [
  "admin.role_automation",
  "admin.user",
  "core.auth.settings.notifications",
  "core.auth.settings.sso",
  "core.global",
  "core.profile_fields",
  "core.search",
  "core.tags",
] as const;

export const ADMIN_USERS_NAMESPACES = [
  "admin.global",
  "admin.user",
  "core.global",
] as const;

export const ADMIN_WARNINGS_NAMESPACES = [
  "admin.moderation.warnings",
  "admin.moderation.warning_reasons",
  "admin.moderation.warning_thresholds",
  "core.global",
  "core.moderation",
] as const;

export const ADMIN_TAGS_NAMESPACES = [
  "admin.content.tags",
  "core.global",
] as const;

export const ADMIN_WORD_FILTER_NAMESPACES = [
  "admin.moderation.word_filter",
  "core.global",
] as const;

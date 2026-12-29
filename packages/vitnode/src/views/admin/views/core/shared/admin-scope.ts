import { adminQueryRoot } from "@/views/admin/table/query";

export type AdminIdentity = null | number;

export const adminScopedQueryRoot = (
  screen: string,
  adminUserId: AdminIdentity,
) => [...adminQueryRoot(screen), adminUserId] as const;

/** One cache entry under that root - a list page, or a single record. */
export const adminScopedQueryKey = (
  screen: string,
  adminUserId: AdminIdentity,
  ...rest: readonly unknown[]
) => [...adminScopedQueryRoot(screen, adminUserId), ...rest] as const;

/** The screen names used below, so a typo is a compile error rather than a miss. */
export const ADMIN_USERS_SCREEN = "users";
export const ADMIN_ROLES_SCREEN = "roles";
export const ADMIN_ROLE_GRANTS_SCREEN = "role-grants";
export const ADMIN_ROLE_PROMOTIONS_SCREEN = "role-promotions";
export const ADMIN_ACCOUNT_DELETIONS_SCREEN = "account-deletions";
export const ADMIN_STAFF_SCREEN = "staff";
export const ADMIN_TAGS_SCREEN = "tags";
export const ADMIN_DASHBOARD_SCREEN = "dashboard";
export const ADMIN_REPORT_REASONS_SCREEN = "report-reasons";
export const ADMIN_PROFILE_FIELDS_SCREEN = "profile-fields";
export const ADMIN_USER_PROFILE_FIELDS_SCREEN = "user-profile-fields";
export const ADMIN_REACTIONS_SCREEN = "reactions";
export const ADMIN_WARNING_REASONS_SCREEN = "warning-reasons";
export const ADMIN_WARNING_THRESHOLDS_SCREEN = "warning-thresholds";
export const ADMIN_BULK_MAIL_SCREEN = "bulk-mail";
export const ADMIN_WORD_FILTER_SCREEN = "word-filter";

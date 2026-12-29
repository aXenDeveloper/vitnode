import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";

const { admin } = coreStaffPermissions;

export const ADMIN_USER_PERMISSIONS = {
  create: admin.users.canCreate,
  delete: admin.users.canDelete,
  edit: admin.users.canEdit,
  editAdmin: admin.users.canEditAdmin,
  manageHolds: admin.users.canManageHolds,
  resetMfa: admin.users.canResetMfa,
  view: admin.users.canView,
  viewHiddenPresence: admin.users.canViewHiddenPresence,
  viewProfileFields: admin.users.canViewProfileFields,
  editProfileFields: admin.users.canEditProfileFields,
} as const;

export const ADMIN_PROFILE_FIELD_PERMISSIONS = {
  delete: admin.profile_fields.canDelete,
  manage: admin.profile_fields.canManage,
  view: admin.profile_fields.canView,
} as const;

export const ADMIN_DEBUG_PERMISSIONS = {
  ai: admin.ai.canView,
  cleanQueue: admin.queue.canClean,
  clearCache: admin.debug.canClearCache,
  cron: admin.cron.canView,
  plugins: admin.plugins.canView,
  queue: admin.queue.canView,
  manageSiteStatus: admin.site_status.canManage,
  siteStatus: admin.site_status.canView,
  system: admin.system.canView,
  testAi: admin.system.canTestAi,
  testEmail: admin.system.canSendTestEmail,
  testPush: admin.system.canTestPush,
  testStorage: admin.system.canTestStorage,
  view: admin.debug.canView,
} as const;

export const ADMIN_SEARCH_PERMISSIONS = {
  manage: admin.system.canManageSearch,
} as const;

export const ADMIN_ROLE_PERMISSIONS = {
  create: admin.roles.canCreate,
  delete: admin.roles.canDelete,
  deleteAdmin: admin.roles.canDeleteAdmin,
  edit: admin.roles.canEdit,
  editAdmin: admin.roles.canEditAdmin,
  promotions: admin.roles.canManagePromotions,
  sanctions: admin.roles.canManageSanctions,
  temporary: admin.roles.canManageTemporaryRoles,
  view: admin.roles.canView,
} as const;

export const ADMIN_REACTION_PERMISSIONS = {
  manage: admin.reactions.canManage,
  view: admin.reactions.canView,
} as const;

export const ADMIN_REPORT_REASON_PERMISSIONS = {
  create: admin.report_reasons.canCreate,
  delete: admin.report_reasons.canDelete,
  edit: admin.report_reasons.canEdit,
  view: admin.report_reasons.canView,
} as const;

export const ADMIN_TAG_PERMISSIONS = {
  archive: admin.tags.canArchive,
  create: admin.tags.canCreate,
  edit: admin.tags.canEdit,
  merge: admin.tags.canMerge,
  view: admin.tags.canView,
} as const;

export const ADMIN_BULK_MAIL_PERMISSIONS = {
  create: admin.bulk_mail.canCreate,
  send: admin.bulk_mail.canSend,
  sendNotice: admin.bulk_mail.canSendNotice,
  view: admin.bulk_mail.canView,
} as const;

export const ADMIN_WARNING_PERMISSIONS = {
  manage: admin.warning_settings.canManage,
  view: admin.warning_settings.canView,
} as const;

export const ADMIN_WORD_FILTER_PERMISSIONS = {
  manage: admin.word_filters.canManage,
  view: admin.word_filters.canView,
} as const;

export const staffPermissionModuleFor = (
  type: PermissionStaffType,
): "staff_admins" | "staff_moderators" =>
  type === "admin" ? "staff_admins" : "staff_moderators";

/** The permissions that manage the admin or the moderator staff list. */
export const adminStaffPermissions = (type: PermissionStaffType) => {
  const permissions = admin[staffPermissionModuleFor(type)];

  return {
    create: permissions.canCreate,
    delete: permissions.canDelete,
    edit: permissions.canEdit,
    view: permissions.canView,
  } as const;
};

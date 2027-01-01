import { defineAuditActions } from "@vitnode/api/lib/audit/actions";

/** Changes to the prefix library (AdminCP → Forum → Prefixes). */
export const forumPrefixAuditActions = defineAuditActions([
  { action: "prefix.created", targetType: "prefix" },
  { action: "prefix.updated", targetType: "prefix" },
  { action: "prefix.merged", targetType: "prefix" },
  { action: "prefix.deleted", targetType: "prefix" },
]);

/**
 * What a moderator's change to a topic's solution leaves in the moderator
 * log (AdminCP → Staff → Moderators → Logs), scoped to the topic's forum. A
 * topic starter's own choices are not logged.
 */
export const forumAuditActions = defineAuditActions([
  { action: "solution.selected", targetType: "topic" },
  { action: "solution.replaced", targetType: "topic" },
  { action: "solution.cleared", targetType: "topic" },
]);

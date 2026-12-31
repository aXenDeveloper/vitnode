import { defineAuditActions } from "@vitnode/api/lib/audit/actions";

/**
 * What a moderator's change to a topic's solution leaves in the moderator
 * log (AdminCP → Staff → Moderators → Logs), scoped to the topic's forum. A
 * topic starter's own choices are not logged.
 */
export const forumAuditActions = defineAuditActions([
  { action: "topic.merged", targetType: "topic" },
  { action: "topic.split", targetType: "topic" },
  { action: "solution.selected", targetType: "topic" },
  { action: "solution.replaced", targetType: "topic" },
  { action: "solution.cleared", targetType: "topic" },
]);

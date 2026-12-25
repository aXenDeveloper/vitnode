import { defineAuditActions } from "@vitnode/api/lib/audit/actions";

/**
 * What staff do in chats, in the Activity Logs. Entries name who, whom, why
 * and until when - never what a message said.
 */
export const chatsAuditActions = defineAuditActions([
  { action: "settings.updated", targetType: "settings" },
  { action: "member.silenced", targetType: "user" },
  { action: "member.unsilenced", targetType: "user" },
  { action: "message.removed", targetType: "message" },
  { action: "message.pinned", targetType: "message" },
  { action: "message.unpinned", targetType: "message" },
]);

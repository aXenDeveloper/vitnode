import { defineAuditActions } from "@vitnode/api/lib/audit/actions";

/** Poll management the forum records in the audit log. Never a ballot. */
export const forumPollAuditActions = defineAuditActions([
  { action: "poll.updated", targetType: "poll" },
  { action: "poll.removed", targetType: "poll" },
  { action: "poll.reopened", targetType: "poll" },
  { action: "poll.closed", targetType: "poll" },
  { action: "poll.suppressed", targetType: "poll" },
  { action: "poll.unsuppressed", targetType: "poll" },
  { action: "poll.proposal.applied", targetType: "poll" },
  { action: "poll.proposal.discarded", targetType: "poll" },
]);

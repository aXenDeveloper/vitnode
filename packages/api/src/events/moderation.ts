import { z } from "zod";

import { SANCTION_TYPES } from "@/lib/moderation/warnings";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";
import { eventDate } from "./wire";

const pluginId = manifest.id;

export const moderationBanCreatedEvent = defineEvent({
  pluginId,
  name: "moderation.ban.created",
  /** The banned value is personal data, so it is not part of the payload. */
  payload: z.object({
    banId: z.number().int(),
    kind: z.enum(["ip", "email", "email_domain"]),
    sanctionId: z.number().int().nullable(),
    scope: z.enum(["registration", "all"]),
  }),
});

export const moderationBanDeletedEvent = defineEvent({
  pluginId,
  name: "moderation.ban.deleted",
  payload: z.object({
    banId: z.number().int(),
    kind: z.enum(["ip", "email", "email_domain"]),
    scope: z.enum(["registration", "all"]),
  }),
});

export const moderationReportActionEvent = defineEvent({
  pluginId,
  name: "moderation.report.action",
  payload: z.object({
    action: z.enum(["hide", "unhide"]),
    pluginId: z.string(),
    reportId: z.number().int(),
    targetId: z.string(),
    targetType: z.string(),
  }),
});

export const moderationReportAssignedEvent = defineEvent({
  pluginId,
  name: "moderation.report.assigned",
  payload: z.object({
    assigneeId: z.number().int().nullable(),
    previousAssigneeId: z.number().int().nullable(),
    reportId: z.number().int(),
  }),
});

export const moderationReportCreatedEvent = defineEvent({
  pluginId,
  name: "moderation.report.created",
  payload: z.object({
    pluginId: z.string(),
    reason: z.string(),
    reportId: z.number().int(),
    targetId: z.string(),
    targetType: z.string(),
  }),
});

export const moderationReportNoteDeletedEvent = defineEvent({
  pluginId,
  name: "moderation.report.note_deleted",
  payload: z.object({
    noteId: z.number().int(),
    reportId: z.number().int(),
  }),
});

export const moderationReportNoteUpdatedEvent = defineEvent({
  pluginId,
  name: "moderation.report.note_updated",
  payload: z.object({
    noteId: z.number().int(),
    reportId: z.number().int(),
  }),
});

export const moderationReportReopenedEvent = defineEvent({
  pluginId,
  name: "moderation.report.reopened",
  payload: z.object({ reportId: z.number().int() }),
});

export const moderationReportReorderedEvent = defineEvent({
  pluginId,
  name: "moderation.report.reordered",
  payload: z.object({
    anchorId: z.number().int(),
    reportId: z.number().int(),
    side: z.enum(["above", "below"]),
  }),
});

export const moderationReportResolvedEvent = defineEvent({
  pluginId,
  name: "moderation.report.resolved",
  payload: z.object({
    reportId: z.number().int(),
    resolution: z.string(),
  }),
});

export const moderationReportReasonCreatedEvent = defineEvent({
  pluginId,
  name: "moderation.report_reason.created",
  payload: z.object({ code: z.string(), reasonId: z.number().int() }),
});

export const moderationReportReasonDeletedEvent = defineEvent({
  pluginId,
  name: "moderation.report_reason.deleted",
  payload: z.object({ code: z.string(), reasonId: z.number().int() }),
});

export const moderationReportReasonReorderedEvent = defineEvent({
  pluginId,
  name: "moderation.report_reason.reordered",
  payload: z.object({ reasonIds: z.array(z.number().int()) }),
});

export const moderationReportReasonUpdatedEvent = defineEvent({
  pluginId,
  name: "moderation.report_reason.updated",
  payload: z.object({ code: z.string(), reasonId: z.number().int() }),
});

export const moderationSanctionAppliedEvent = defineEvent({
  pluginId,
  name: "moderation.sanction.applied",
  payload: z.object({
    /** ISO string on the wire, a `Date` for listeners; `null` for an indefinite sanction. */
    endsAt: eventDate().nullable(),
    sanctionId: z.number().int(),
    source: z.enum(["manual", "threshold"]),
    thresholdId: z.number().int().nullable(),
    type: z.enum(SANCTION_TYPES),
    userId: z.number().int(),
    warningId: z.number().int().nullable(),
  }),
});

export const moderationSanctionRevokedEvent = defineEvent({
  pluginId,
  name: "moderation.sanction.revoked",
  payload: z.object({
    revokedById: z.number().int(),
    sanctionId: z.number().int(),
    /** Left out by versions that only had suspensions. */
    type: z.enum(SANCTION_TYPES).optional(),
    userId: z.number().int(),
  }),
});

export const moderationWarningIssuedEvent = defineEvent({
  pluginId,
  name: "moderation.warning.issued",
  payload: z.object({
    issuedById: z.number().int(),
    pluginId: z.string().nullable(),
    points: z.number(),
    reasonId: z.number().int().nullable(),
    reportId: z.number().int().nullable(),
    targetId: z.string().nullable(),
    targetType: z.string().nullable(),
    userId: z.number().int(),
    warningId: z.number().int(),
  }),
});

export const moderationWarningRevokedEvent = defineEvent({
  pluginId,
  name: "moderation.warning.revoked",
  payload: z.object({
    revokedById: z.number().int(),
    userId: z.number().int(),
    warningId: z.number().int(),
  }),
});

export const moderationWarningReasonCreatedEvent = defineEvent({
  pluginId,
  name: "moderation.warning_reason.created",
  payload: z.object({ reasonId: z.number().int() }),
});

export const moderationWarningReasonUpdatedEvent = defineEvent({
  pluginId,
  name: "moderation.warning_reason.updated",
  payload: z.object({ reasonId: z.number().int() }),
});

export const moderationWarningThresholdCreatedEvent = defineEvent({
  pluginId,
  name: "moderation.warning_threshold.created",
  payload: z.object({ thresholdId: z.number().int() }),
});

export const moderationWarningThresholdDeletedEvent = defineEvent({
  pluginId,
  name: "moderation.warning_threshold.deleted",
  payload: z.object({ thresholdId: z.number().int() }),
});

export const moderationWarningThresholdUpdatedEvent = defineEvent({
  pluginId,
  name: "moderation.warning_threshold.updated",
  payload: z.object({ thresholdId: z.number().int() }),
});

/** Every `moderation.*` event core defines. */
export const moderationEventDefinitions = [
  moderationBanCreatedEvent,
  moderationBanDeletedEvent,
  moderationReportActionEvent,
  moderationReportAssignedEvent,
  moderationReportCreatedEvent,
  moderationReportNoteDeletedEvent,
  moderationReportNoteUpdatedEvent,
  moderationReportReopenedEvent,
  moderationReportReorderedEvent,
  moderationReportResolvedEvent,
  moderationReportReasonCreatedEvent,
  moderationReportReasonDeletedEvent,
  moderationReportReasonReorderedEvent,
  moderationReportReasonUpdatedEvent,
  moderationSanctionAppliedEvent,
  moderationSanctionRevokedEvent,
  moderationWarningIssuedEvent,
  moderationWarningRevokedEvent,
  moderationWarningReasonCreatedEvent,
  moderationWarningReasonUpdatedEvent,
  moderationWarningThresholdCreatedEvent,
  moderationWarningThresholdDeletedEvent,
  moderationWarningThresholdUpdatedEvent,
];

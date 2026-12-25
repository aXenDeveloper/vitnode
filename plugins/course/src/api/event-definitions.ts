import { defineAuditActions } from "@vitnode/api/lib/audit/actions";
import { buildNotificationType } from "@vitnode/api/lib/notifications/registry";
import { z } from "zod";

import { defineEvent } from "@/api/builders";

/** Post-commit signal only. Never put work, marks or private lesson text into events. */
export const courseChangedEvent = defineEvent({
  name: "course.changed",
  payload: z.object({
    courseId: z.number().int().positive(),
    change: z.enum([
      "created",
      "updated",
      "published",
      "enrolled",
      "revoked",
      "completed",
      "submitted",
      "graded",
    ]),
    actorId: z.number().int().positive(),
  }),
});

/** An assessed submission is visible after the student authenticates again. */
export const courseGradedNotification = buildNotificationType({
  id: "course.graded",
  category: "content",
  icon: "graduation-cap",
  schema: z.object({}),
  version: 1,
  label: "@vitnode/course.notifications.label",
  defaults: { email: "none", inApp: true },
  present: ({ t }) => ({
    target: "/courses",
    title: t("@vitnode/course.notifications.graded"),
  }),
});

/** Staff changes tracked by Activity Logs. */
export const courseAuditActions = defineAuditActions([
  { action: "course.created", targetType: "course" },
  { action: "course.updated", targetType: "course" },
  { action: "course.published", targetType: "course" },
  { action: "course.enrolled", targetType: "course" },
  { action: "course.revoked", targetType: "course" },
  { action: "course.graded", targetType: "attempt" },
  { action: "course.exported", targetType: "course" },
]);

import { buildNotificationType } from "@vitnode/api/lib/notifications/registry";
import { inArray } from "drizzle-orm";
import { z } from "zod";

import { active, local } from "../calendar";
import { hr_people } from "../database/hr";
export const hrNotice = buildNotificationType({
  id: "hr.update",
  version: 1,
  schema: z.object({
    event: z.enum([
      "approved",
      "rejected",
      "review",
      "change",
      "reminder",
      "parking",
      "invite",
      "benefit",
      "cancelled",
    ]),
    zone: z.string(),
  }),
  category: "account",
  label: "@vitnode/hr.updates.label",
  icon: "calendar-check",
  defaults: { inApp: true, email: "immediate" },
  email: true,
  present: ({ data, t }) => ({
    title: t("@vitnode/hr.updates." + data.event),
    target: data.event === "review" ? "/hr/team" : "/hr",
  }),
  access: async ({ c, userIds, data }) => {
    const rows = await c
      .get("db")
      .select()
      .from(hr_people)
      .where(inArray(hr_people.userId, [...userIds]));
    const today = local(data.zone).slice(0, 10);
    return rows.flatMap(p =>
      p.userId && active(p.profile.start, p.profile.end, today)
        ? [p.userId]
        : [],
    );
  },
});

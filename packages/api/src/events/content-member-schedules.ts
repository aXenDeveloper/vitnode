import { z } from "zod";

import { CONTENT_MEMBER_SCHEDULE_HOLD_REASONS } from "@/content/member-schedules";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const memberSchedule = {
  contentId: z.string(),
  contentTypeId: z.string(),
  /** The author the record is published for. */
  ownerId: z.number().int(),
  pluginId: z.string(),
  scheduledFor: z.iso.datetime(),
  scheduleId: z.number().int(),
};

/**
 * A member's scheduled record did not go live at its time and waits for its
 * author: approved late, a role or access lost, or the record changed. The
 * author is notified privately; nothing was published.
 */
export const contentMemberScheduleHeldEvent = defineEvent({
  pluginId,
  name: "content.member_schedule.held",
  payload: z.object({
    ...memberSchedule,
    reason: z.enum(CONTENT_MEMBER_SCHEDULE_HOLD_REASONS),
  }),
});

/** Every `content.member_schedule.*` event core defines. */
export const contentMemberScheduleEventDefinitions = [
  contentMemberScheduleHeldEvent,
];

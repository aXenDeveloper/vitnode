import { z } from "zod";

import {
  ANNOUNCEMENT_PLACEMENTS,
  ANNOUNCEMENT_STATUSES,
} from "@/lib/announcements/const";
import { zodAnnouncementTarget } from "@/lib/announcements/schema";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const announcement = {
  announcementId: z.number().int(),
  /** The moderator who acted. */
  actorId: z.number().int(),
  placement: z.enum(ANNOUNCEMENT_PLACEMENTS),
  /** Empty for a site-wide notice. */
  targets: z.array(zodAnnouncementTarget),
  /** The status right after the change, at the server clock. */
  status: z.enum(ANNOUNCEMENT_STATUSES),
  /** Bumps on a material edit; dismissals of an older revision no longer hide it. */
  contentRevision: z.number().int(),
};

/** A moderator created an announcement (as a draft or published at once). Fires after commit. */
export const announcementCreatedEvent = defineEvent({
  pluginId,
  name: "announcement.created",
  payload: z.object(announcement),
});

/**
 * A moderator edited an announcement. `material` is `true` when the copy,
 * call to action or tone changed - members who dismissed it see it once more.
 * Fires after commit.
 */
export const announcementUpdatedEvent = defineEvent({
  pluginId,
  name: "announcement.updated",
  payload: z.object({ ...announcement, material: z.boolean() }),
});

/**
 * A moderator published, paused, resumed or archived an announcement.
 * Scheduled notices going live and live ones expiring fire nothing: those
 * transitions are derived from the clock at read time. Fires after commit.
 */
export const announcementStatusChangedEvent = defineEvent({
  pluginId,
  name: "announcement.status_changed",
  payload: z.object({
    ...announcement,
    action: z.enum(["published", "paused", "resumed", "archived"]),
  }),
});

export const announcementEventDefinitions = [
  announcementCreatedEvent,
  announcementUpdatedEvent,
  announcementStatusChangedEvent,
];

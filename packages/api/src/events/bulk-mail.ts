import { z } from "zod";

import { BULK_MAIL_KINDS } from "@/lib/bulk-mail/const";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const zodMailRef = z.object({
  kind: z.enum(BULK_MAIL_KINDS),
  mailId: z.number().int(),
});

/** A bulk mail draft was created in AdminCP → Users → Bulk mail. */
export const bulkMailCreatedEvent = defineEvent({
  pluginId,
  name: "bulk_mail.created",
  payload: zodMailRef.extend({ createdById: z.number().int().nullable() }),
});

/** A draft or scheduled bulk mail was edited. */
export const bulkMailUpdatedEvent = defineEvent({
  pluginId,
  name: "bulk_mail.updated",
  payload: zodMailRef,
});

/** A draft bulk mail was deleted. */
export const bulkMailDeletedEvent = defineEvent({
  pluginId,
  name: "bulk_mail.deleted",
  payload: zodMailRef,
});

/**
 * Sending started - right away, or when the scheduled time came. The
 * recipient count is frozen at this point.
 */
export const bulkMailStartedEvent = defineEvent({
  pluginId,
  name: "bulk_mail.started",
  payload: zodMailRef.extend({ totalRecipients: z.number().int() }),
});

/** The last batch went out. `failedCount` copies the provider refused. */
export const bulkMailCompletedEvent = defineEvent({
  pluginId,
  name: "bulk_mail.completed",
  payload: zodMailRef.extend({
    failedCount: z.number().int(),
    sentCount: z.number().int(),
  }),
});

/** A scheduled, sending or paused bulk mail was cancelled for good. */
export const bulkMailCancelledEvent = defineEvent({
  pluginId,
  name: "bulk_mail.cancelled",
  payload: zodMailRef.extend({
    failedCount: z.number().int(),
    sentCount: z.number().int(),
  }),
});

/** Every `bulk_mail.*` event core defines. */
export const bulkMailEventDefinitions = [
  bulkMailCreatedEvent,
  bulkMailUpdatedEvent,
  bulkMailDeletedEvent,
  bulkMailStartedEvent,
  bulkMailCompletedEvent,
  bulkMailCancelledEvent,
];

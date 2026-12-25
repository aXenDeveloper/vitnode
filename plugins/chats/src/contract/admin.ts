import { z } from "zod";

import { zodChatsSettings } from "./settings";
import { zodText } from "./text";

const zodId = z.number().int().positive();

/** The longest silence: 30 days. A member who should stay out for good needs a sanction. */
export const SILENCE_MAX_MINUTES = 30 * 24 * 60;

export const zodSilenceInput = z.object({
  userId: zodId,
  minutes: z.number().int().min(1).max(SILENCE_MAX_MINUTES),
  reason: zodText().trim().min(1).max(500),
});
export type SilenceInput = z.infer<typeof zodSilenceInput>;

/** A silence in the global chat, current or past. `isActive` as of the response. */
export const zodRestriction = z.object({
  id: zodId,
  userId: zodId,
  /** Who silenced them; `null` once that account is deleted. */
  actorId: z.number().int().nullable(),
  reason: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  isActive: z.boolean(),
});
export type Restriction = z.infer<typeof zodRestriction>;

/**
 * AdminCP → Chats, with the `revision` the next save has to send back.
 * `isPrivateStorageReady: false` means the storage adapter has no private
 * store, so attachments stay off whatever the settings say.
 */
export const zodAdminSettings = zodChatsSettings.extend({
  revision: z.number().int().min(0),
  isPrivateStorageReady: z.boolean(),
});
export type AdminSettings = z.infer<typeof zodAdminSettings>;

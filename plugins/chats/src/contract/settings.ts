import { z } from "zod";

import {
  CONTACT_AUDIENCES,
  FILE_KINDS,
  MAX_FILES_PER_MESSAGE,
  PANEL_SIDES,
  SUMMARY_MAX_MESSAGES,
  TRANSLATE_MAX_MESSAGES,
  TRANSLATION_MODES,
} from "./values";

/** AdminCP → Chats. Every default is safe for an install that just added the plugin. */
export const zodChatsSettings = z.object({
  directEnabled: z.boolean().default(true),
  groupsEnabled: z.boolean().default(true),
  scheduledEnabled: z.boolean().default(true),
  filesEnabled: z.boolean().default(true),
  fileKinds: z.array(z.enum(FILE_KINDS)).default(["image", "document"]),
  maxFilesPerMessage: z
    .number()
    .int()
    .min(1)
    .max(MAX_FILES_PER_MESSAGE)
    .default(5),
  /** Days direct and group messages are kept; `null` keeps them. */
  privateRetentionDays: z
    .number()
    .int()
    .min(1)
    .max(3650)
    .nullable()
    .default(null),
  globalEnabled: z.boolean().default(false),
  globalReadOnly: z.boolean().default(false),
  globalSlowModeSeconds: z.number().int().min(0).max(3600).default(0),
  globalFilesEnabled: z.boolean().default(false),
  globalRetentionDays: z.number().int().min(1).max(3650).nullable().default(90),
  /** What a new member's "Who can message me" starts as. */
  defaultAudience: z
    .enum(["members", "following", "mutual", "nobody"])
    .default("members"),
  /** Direct and group chats may be sent to the AI provider, with everyone's consent. */
  privateAiEnabled: z.boolean().default(false),
  globalAiEnabled: z.boolean().default(false),
  summaryMinUnread: z.number().int().min(1).max(200).default(10),
  summaryMaxMessages: z
    .number()
    .int()
    .min(10)
    .max(SUMMARY_MAX_MESSAGES)
    .default(SUMMARY_MAX_MESSAGES),
  translateMaxMessages: z
    .number()
    .int()
    .min(1)
    .max(TRANSLATE_MAX_MESSAGES)
    .default(TRANSLATE_MAX_MESSAGES),
});
export type ChatsSettings = z.infer<typeof zodChatsSettings>;

/** What every signed-in member's browser needs of them. */
export const zodPublicSettings = zodChatsSettings.pick({
  directEnabled: true,
  fileKinds: true,
  filesEnabled: true,
  globalAiEnabled: true,
  globalEnabled: true,
  globalFilesEnabled: true,
  globalReadOnly: true,
  globalSlowModeSeconds: true,
  groupsEnabled: true,
  maxFilesPerMessage: true,
  privateAiEnabled: true,
  scheduledEnabled: true,
  summaryMinUnread: true,
});

const zodMinuteOfDay = z.number().int().min(0).max(1439);
const zodLocale = z.string().min(2).max(32);

export const zodChatsPreferences = z.object({
  // Who can reach me
  allowDirect: z.boolean().default(true),
  allowInvites: z.boolean().default(true),
  audience: z.enum(CONTACT_AUDIENCES).default("members"),
  audienceRoleIds: z.array(z.number().int().positive()).max(50).default([]),
  /** Members outside the audience may send one text-only request. */
  allowRequests: z.boolean().default(true),
  // What others see
  shareTyping: z.boolean().default(true),
  shareReceipts: z.boolean().default(true),
  // Notifications
  toastPreviews: z.boolean().default(true),
  browserNotifications: z.boolean().default(false),
  /** Do not disturb until this ISO time. */
  dndUntil: z.string().nullable().default(null),
  quietHours: z
    .object({ from: zodMinuteOfDay, to: zodMinuteOfDay })
    .nullable()
    .default(null),
  // Global chat panel
  panelSide: z.enum(PANEL_SIDES).default("right"),
  panelWidth: z.number().int().min(280).max(560).default(360),
  panelPinned: z.boolean().default(false),
  // Translation and AI
  aiPrivate: z.boolean().default(false),
  aiGlobal: z.boolean().default(false),
  translateDirect: z.enum(TRANSLATION_MODES).default("manual"),
  translateGroup: z.enum(TRANSLATION_MODES).default("manual"),
  translateGlobal: z.enum(TRANSLATION_MODES).default("manual"),
  /** `null` is the language the member reads the site in. */
  translateTo: zodLocale.nullable().default(null),
  translateIgnored: z.array(zodLocale).max(50).default([]),
  translateShowOriginal: z.boolean().default(false),
});
export type ChatsPreferences = z.infer<typeof zodChatsPreferences>;

/**
 * Everything about the viewer that is not a conversation: their choices, the
 * site's switches and their own limits. `null` limits are unlimited.
 */
export const zodViewerProfile = z.object({
  preferences: zodChatsPreferences,
  settings: zodPublicSettings,
  timeZone: z.string(),
  limits: z.object({
    canUse: z.boolean(),
    canStart: z.boolean(),
    canCreateGroups: z.boolean(),
    newPerDay: z.number().int().nullable(),
    startedToday: z.number().int(),
    /** ISO time the next start frees up, when today's are used. */
    nextStartAt: z.string().nullable(),
    maxActive: z.number().int().nullable(),
    active: z.number().int(),
    maxOwnedGroups: z.number().int().nullable(),
    ownedGroups: z.number().int(),
    maxGroupMembers: z.number().int(),
    maxLength: z.number().int(),
    maxFileMb: z.number().int(),
    canUpload: z.boolean(),
    canSchedule: z.boolean(),
    canReadGlobal: z.boolean(),
    canPostGlobal: z.boolean(),
    /** Remove anyone's messages from the global chat. */
    canModerateGlobal: z.boolean(),
    canPinGlobal: z.boolean(),
    canSilenceGlobal: z.boolean(),
    canTranslate: z.boolean(),
    canSummarize: z.boolean(),
  }),
});
export type ViewerProfile = z.infer<typeof zodViewerProfile>;

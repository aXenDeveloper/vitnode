import { z } from "@hono/zod-openapi";

import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_LIMITS,
  ANNOUNCEMENT_PLACEMENTS,
  ANNOUNCEMENT_STATUSES,
  ANNOUNCEMENT_TONES,
} from "@/lib/announcements/const";
import { zodAnnouncementInput } from "@/lib/announcements/schema";

import { json, reportPersonSchema } from "./moderation.schema";

export const announcementIdParams = z.object({
  id: z.coerce.number().int().positive().max(2_147_483_647),
});

const multiLang = z.array(
  z.object({ languageCode: z.string(), value: z.string() }),
);

const actionPermissionsSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
  publish: z.boolean(),
  archive: z.boolean(),
});

export const announcementTargetViewSchema = z.object({
  family: z.string(),
  resourceId: z.string(),
  includeDescendants: z.boolean(),
  /** `null` when the resource or its plugin is gone: the target then matches no page. */
  label: z.string().nullable(),
  context: z.array(z.string()),
});

export const announcementViewSchema = z.object({
  id: z.number(),
  title: multiLang,
  body: multiLang,
  ctaLabel: multiLang,
  ctaHref: z.string().nullable(),
  tone: z.enum(ANNOUNCEMENT_TONES),
  dismissible: z.boolean(),
  priority: z.number(),
  placement: z.enum(ANNOUNCEMENT_PLACEMENTS),
  targets: z.array(announcementTargetViewSchema),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES),
  roleIds: z.array(z.number()),
  status: z.enum(ANNOUNCEMENT_STATUSES),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  pausedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  contentRevision: z.number(),
  version: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  author: reportPersonSchema.nullable(),
  editor: reportPersonSchema.nullable(),
  /** `false` when whoever published it lost the publish right, so readers no longer see it. */
  publisherValid: z.boolean(),
  /** What this moderator may do with it, checked against every target. */
  permissions: z.object({
    edit: z.boolean(),
    publish: z.boolean(),
    archive: z.boolean(),
    /** Why `edit` is `false` when it is: an i18n key suffix. */
    reason: z.enum(["archived", "publish_required", "scope_denied"]).nullable(),
  }),
});

export const announcementAccessSchema = z.object({
  site: actionPermissionsSchema,
  families: z.array(
    actionPermissionsSchema.extend({
      id: z.string(),
      label: z.string(),
      pluginId: z.string(),
      hierarchical: z.boolean(),
    }),
  ),
});

export const announcementListQuery = z.object({
  status: z.enum(["all", ...ANNOUNCEMENT_STATUSES]).default("all"),
  /** `site`, or a placement family id. */
  scope: z.string().max(64).optional(),
  authorId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(100).optional(),
  /** Window filters on the start, UTC. */
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().positive().max(10_000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .positive()
    .max(100)
    .default(ANNOUNCEMENT_LIMITS.pageSize),
});

export const announcementWriteBody = z.object({
  announcement: zodAnnouncementInput,
  /** `draft` saves without publishing; `publish` makes it live now or at its start. */
  intent: z.enum(["draft", "publish"]),
});

export const announcementCreateBody = announcementWriteBody.extend({
  /** A key the editor generates once per form; a retried submit returns the first result. */
  requestKey: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,64}$/)
    .nullable(),
});

export const announcementUpdateBody = announcementWriteBody.extend({
  version: z.number().int().positive(),
});

export const announcementStatusBody = z.object({
  action: z.enum(["publish", "pause", "resume", "archive"]),
  version: z.number().int().positive(),
  /** A new end, UTC; required to resume a notice whose end has passed. */
  endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
});

export const announcementErrorSchema = z.object({
  error: z.string(),
  currentVersion: z.number().optional(),
  denied: z
    .array(
      z.object({
        family: z.string(),
        resourceId: z.string(),
        includeDescendants: z.boolean(),
      }),
    )
    .optional(),
});

export const announcementErrors = {
  400: json(announcementErrorSchema, "Invalid input or an unknown target"),
  401: { description: "Sign in first" },
  403: json(
    announcementErrorSchema,
    "Not allowed for this moderator or one of the selected targets",
  ),
  404: json(announcementErrorSchema, "No such announcement in your scope"),
  409: json(
    announcementErrorSchema,
    "Someone changed it first, or it is archived",
  ),
};

export const placementResourceSchema = z.object({
  id: z.string(),
  label: z.string(),
  context: z.array(z.string()),
  hasChildren: z.boolean(),
  /** Whether this moderator may place a notice on it alone, and with everything below. */
  manage: z.boolean(),
  manageTree: z.boolean(),
  publish: z.boolean(),
  publishTree: z.boolean(),
});

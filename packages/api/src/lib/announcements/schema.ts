import { z } from "zod";

import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_LIMITS,
  ANNOUNCEMENT_PLACEMENTS,
  ANNOUNCEMENT_TONES,
  isInternalAnnouncementHref,
} from "./const";

/**
 * The Zod contracts of announcements, shared by the API routes and the
 * ModeratorCP editor. Browser-safe; kept apart from `./const` so the public
 * notice never loads Zod.
 */

const multiLangText = (max: number) =>
  z
    .array(
      z.object({
        languageCode: z.string().min(1).max(32),
        value: z.string().trim().max(max),
      }),
    )
    .max(100);

/** One scoped target: a registered resource, optionally with its descendants. */
export const zodAnnouncementTarget = z.object({
  /** The placement family, e.g. `forum.forums`. */
  family: z.string().min(1).max(64),
  /** The resource id within the family, e.g. a forum's id `"12"`. */
  resourceId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  /** Also show the notice on everything below the resource. */
  includeDescendants: z.boolean(),
});
export type AnnouncementTarget = z.output<typeof zodAnnouncementTarget>;

/**
 * What the ModeratorCP editor sends to create or edit an announcement.
 * Validation that needs the database - targets, roles, permissions - runs in
 * the service.
 */
export const zodAnnouncementInput = z
  .object({
    title: multiLangText(ANNOUNCEMENT_LIMITS.titleMax),
    body: multiLangText(ANNOUNCEMENT_LIMITS.bodyMax),
    ctaLabel: multiLangText(ANNOUNCEMENT_LIMITS.ctaLabelMax),
    ctaHref: z
      .string()
      .trim()
      .max(ANNOUNCEMENT_LIMITS.ctaHrefMax)
      .nullable()
      .refine(value => value === null || isInternalAnnouncementHref(value), {
        message: "invalid_cta_href",
      }),
    tone: z.enum(ANNOUNCEMENT_TONES),
    dismissible: z.boolean(),
    priority: z
      .number()
      .int()
      .min(ANNOUNCEMENT_LIMITS.priorityMin)
      .max(ANNOUNCEMENT_LIMITS.priorityMax),
    /** UTC. `null` starts the notice the moment it is published. */
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    /** UTC, exclusive. `null` keeps the notice up until someone ends it. */
    endsAt: z.iso.datetime({ offset: true }).nullable(),
    audience: z.enum(ANNOUNCEMENT_AUDIENCES),
    roleIds: z
      .array(z.number().int().positive())
      .max(ANNOUNCEMENT_LIMITS.maxRoles),
    placement: z.enum(ANNOUNCEMENT_PLACEMENTS),
    targets: z.array(zodAnnouncementTarget).max(ANNOUNCEMENT_LIMITS.maxTargets),
  })
  .superRefine((value, ctx) => {
    if (!value.title.some(item => item.value.trim() !== "")) {
      ctx.addIssue({
        code: "custom",
        message: "title_required",
        path: ["title"],
      });
    }
    if (
      value.startsAt &&
      value.endsAt &&
      Date.parse(value.endsAt) <= Date.parse(value.startsAt)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "ends_before_start",
        path: ["endsAt"],
      });
    }
    if (value.ctaHref && !value.ctaLabel.some(item => item.value.trim())) {
      ctx.addIssue({
        code: "custom",
        message: "cta_label_required",
        path: ["ctaLabel"],
      });
    }
    if (value.audience === "roles" && value.roleIds.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "roles_required",
        path: ["roleIds"],
      });
    }
    // An empty scoped selection must never fall back to the whole site.
    if (value.placement === "scoped" && value.targets.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "targets_required",
        path: ["targets"],
      });
    }
    if (value.placement === "site" && value.targets.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: "site_has_no_targets",
        path: ["targets"],
      });
    }
    const keys = new Set<string>();
    for (const target of value.targets) {
      const key = `${target.family}|${target.resourceId}`;
      if (keys.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: "duplicate_target",
          path: ["targets"],
        });
        break;
      }
      keys.add(key);
    }
  });
export type AnnouncementInput = z.output<typeof zodAnnouncementInput>;

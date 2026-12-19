import { z } from "zod";

import type { MultiLangValue } from "../helpers/lang-value";

/**
 * Targeted announcements: the browser-safe contract shared by the API, the
 * ModeratorCP editor and the public notice. Nothing here reads the database.
 *
 * An announcement is never stored with a status. Its state comes from three
 * timestamps and the clock (see {@link deriveAnnouncementStatus}), so a
 * scheduled notice goes live and a live one expires without a job running.
 */

/** How the notice looks: a semantic tone, never a raw color. */
export const ANNOUNCEMENT_TONES = [
  "info",
  "success",
  "warning",
  "critical",
] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

/** Who may see a notice, before placement and page access narrow it. */
export const ANNOUNCEMENT_AUDIENCES = [
  "everyone",
  "guests",
  "members",
  "roles",
] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

/** `site`: every ordinary public page. `scoped`: only the listed targets. */
export const ANNOUNCEMENT_PLACEMENTS = ["site", "scoped"] as const;
export type AnnouncementPlacementKind =
  (typeof ANNOUNCEMENT_PLACEMENTS)[number];

export const ANNOUNCEMENT_STATUSES = [
  "draft",
  "scheduled",
  "live",
  "paused",
  "expired",
  "archived",
] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

export const ANNOUNCEMENT_LIMITS = {
  titleMax: 120,
  bodyMax: 280,
  ctaLabelMax: 40,
  ctaHrefMax: 500,
  priorityMin: 0,
  priorityMax: 100,
  maxTargets: 25,
  maxRoles: 50,
  /** Eligible notices one page view receives: the first is shown, the rest wait for a dismissal. */
  deliveryMax: 5,
  /** Live and scheduled candidates one delivery reads before ranking. */
  candidateMax: 100,
  pageSize: 25,
} as const;

/**
 * The resource id suffix that means "this resource and everything below it",
 * the same convention moderator scopes use for container trees.
 */
export const ANNOUNCEMENT_TREE_SUFFIX = ":tree";

/** The page cache tag every shared render that read a notice carries. */
export const ANNOUNCEMENTS_PAGE_CACHE_TAG = "core:announcements";

/** The error codes the announcement routes answer with, for the UI to translate. */
export const ANNOUNCEMENT_ERROR_CODES = {
  conflict: "announcement_conflict",
  expiredNeedsEnd: "announcement_expired_needs_end",
  archived: "announcement_archived",
  publishRequired: "announcement_publish_required",
  scopeDenied: "announcement_scope_denied",
  unknownTarget: "announcement_unknown_target",
  notDismissible: "announcement_not_dismissible",
} as const;

export type AnnouncementErrorCode =
  (typeof ANNOUNCEMENT_ERROR_CODES)[keyof typeof ANNOUNCEMENT_ERROR_CODES];

/** The persisted facts a status is derived from. */
export interface AnnouncementLifecycle {
  archivedAt: Date | null;
  endsAt: Date | null;
  pausedAt: Date | null;
  publishedAt: Date | null;
  startsAt: Date | null;
}

/**
 * The status of an announcement at `now`. The start is inclusive and the end
 * exclusive: a notice ending at 12:00 is live at 11:59:59.999 and expired at
 * 12:00. Archived wins over everything, then draft (never published), then
 * paused, then the time window.
 */
export const deriveAnnouncementStatus = (
  {
    archivedAt,
    endsAt,
    pausedAt,
    publishedAt,
    startsAt,
  }: AnnouncementLifecycle,
  now: Date,
): AnnouncementStatus => {
  if (archivedAt) return "archived";
  if (!publishedAt) return "draft";
  if (pausedAt) return "paused";
  if (endsAt && now.getTime() >= endsAt.getTime()) return "expired";
  if (startsAt && now.getTime() < startsAt.getTime()) return "scheduled";

  return "live";
};

/**
 * The next instant the status of `lifecycle` changes by itself, or `null` when
 * only a moderator can change it (draft, paused, archived, expired, or live
 * with no end).
 */
export const nextAnnouncementTransition = (
  lifecycle: AnnouncementLifecycle,
  now: Date,
): Date | null => {
  const status = deriveAnnouncementStatus(lifecycle, now);
  if (status === "scheduled") return lifecycle.startsAt;
  if (status === "live") return lifecycle.endsAt;

  return null;
};

/** A backslash, or any C0 control character or DEL. */
const hasUnsafeCharacter = (value: string): boolean =>
  [...value].some(char => {
    const code = char.codePointAt(0) ?? 0;

    return char === "\\" || code < 0x20 || code === 0x7f;
  });

/**
 * Whether `href` is a destination inside this site: a path starting with one
 * `/`, with no scheme, host, backslash or control character. External links,
 * `javascript:` and protocol-relative URLs (`//evil.example`) are refused.
 */
export const isInternalAnnouncementHref = (href: string): boolean => {
  if (href.length === 0 || href.length > ANNOUNCEMENT_LIMITS.ctaHrefMax) {
    return false;
  }
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  if (hasUnsafeCharacter(href)) return false;

  try {
    const base = "https://vitnode.invalid";
    const url = new URL(href, base);

    return url.origin === base;
  } catch {
    return false;
  }
};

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

/** The fields whose change makes a dismissed notice return once. */
export const ANNOUNCEMENT_MATERIAL_FIELDS = [
  "title",
  "body",
  "ctaLabel",
  "ctaHref",
  "tone",
] as const;

const sameText = (a: MultiLangValue, b: MultiLangValue): boolean => {
  const normalize = (value: MultiLangValue) =>
    value
      .filter(item => item.value.trim() !== "")
      .map(item => `${item.languageCode}\u0000${item.value.trim()}`)
      .sort()
      .join("\u0001");

  return normalize(a) === normalize(b);
};

type MaterialFields = Pick<
  AnnouncementInput,
  "body" | "ctaHref" | "ctaLabel" | "title" | "tone"
>;

/**
 * Whether an edit changes what a reader sees: the copy, the call to action or
 * the tone. Schedule, priority, audience and placement edits are not material,
 * so they do not bring back a notice a member dismissed.
 */
export const isMaterialAnnouncementChange = (
  before: MaterialFields,
  after: MaterialFields,
): boolean =>
  !sameText(before.title, after.title) ||
  !sameText(before.body, after.body) ||
  !sameText(before.ctaLabel, after.ctaLabel) ||
  (before.ctaHref ?? null) !== (after.ctaHref ?? null) ||
  before.tone !== after.tone;

/** A delivered notice, as the public site renders it. Already in one language. */
export interface PublicAnnouncement {
  body: string;
  /** Bumps on every material edit; a dismissal names the revision it hid. */
  contentRevision: number;
  cta: null | { href: string; label: string };
  dismissible: boolean;
  /** UTC; the notice hides itself at this instant. */
  endsAt: null | string;
  id: number;
  title: string;
  tone: AnnouncementTone;
}

/**
 * The context a public page asks notices for: the whole site, or one resource
 * of a registered placement family (a forum, a blog category).
 */
export type AnnouncementPageContext =
  | { family: null; resourceId: null }
  | { family: string; resourceId: string };

/** Paths whose pages never show an ordinary notice: management surfaces and blocking account flows. */
export const ANNOUNCEMENT_EXCLUDED_PATH_PREFIXES = [
  "/admin",
  "/modcp",
  "/login",
  "/register",
  "/terms/accept",
  "/two-factor",
] as const;

/** Whether a public path may show a notice. Locale prefixes are stripped by the caller. */
export const isAnnouncementPathAllowed = (pathname: string): boolean =>
  !ANNOUNCEMENT_EXCLUDED_PATH_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

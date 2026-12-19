import type { Context } from "hono";

import { and, desc, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";

import type { MultiLangValue } from "../helpers/lang-value";
import type { ResolvedStaffPermissionSet } from "../permission-staff";
import type {
  AnnouncementAudience,
  AnnouncementPageContext,
  AnnouncementPlacementKind,
  AnnouncementTone,
  PublicAnnouncement,
} from "./const";
import type { RegisteredAnnouncementPlacement } from "./placements";

import { resolveContentAccessActor } from "../../content/access/server/actor";
import {
  core_announcements,
  core_announcements_dismissals,
  core_announcements_roles,
  core_announcements_targets,
} from "../../database/announcements";
import { core_users } from "../../database/users";
import { resolveStaffPermissions } from "../check-staff-permission";
import { hasText } from "../helpers/lang-value";
import { canOnAnnouncementTarget, canOnSiteAnnouncements } from "./access";
import { ANNOUNCEMENT_LIMITS, isInternalAnnouncementHref } from "./const";
import { findAnnouncementPlacement } from "./placements";

/** A published, unpaused, unarchived notice that has not ended. */
export interface AnnouncementCandidate {
  audience: AnnouncementAudience;
  body: MultiLangValue;
  contentRevision: number;
  ctaHref: null | string;
  ctaLabel: MultiLangValue;
  dismissible: boolean;
  endsAt: Date | null;
  id: number;
  placement: AnnouncementPlacementKind;
  priority: number;
  publishedById: null | number;
  publisherRoleId: null | number;
  roleIds: number[];
  startsAt: Date | null;
  targets: {
    family: string;
    includeDescendants: boolean;
    resourceId: string;
  }[];
  title: MultiLangValue;
  tone: AnnouncementTone;
}

export interface AnnouncementViewer {
  /** Every role the viewer holds, primary and secondary. Empty for a guest. */
  roleIds: readonly number[];
  userId: null | number;
}

/**
 * How specific a candidate is for a page: `-1` when it does not apply, `0`
 * for a site-wide notice, and above that the closer the matching target is to
 * the page's own resource (its own target beats an ancestor's subtree).
 */
export const announcementSpecificity = (
  candidate: Pick<AnnouncementCandidate, "placement" | "targets">,
  page: null | { chain: readonly string[]; family: string },
): number => {
  if (candidate.placement === "site") return 0;
  if (!page) return -1;

  let best = -1;
  for (const target of candidate.targets) {
    if (target.family !== page.family) continue;
    const depth = page.chain.indexOf(target.resourceId);
    if (depth === -1) continue;
    if (depth > 0 && !target.includeDescendants) continue;
    best = Math.max(best, 1000 - depth);
  }

  return best;
};

/** Whether the viewer is in the notice's audience. Guests are never members of a role list. */
export const isInAnnouncementAudience = (
  candidate: Pick<AnnouncementCandidate, "audience" | "roleIds">,
  viewer: AnnouncementViewer,
): boolean => {
  switch (candidate.audience) {
    case "everyone": {
      return true;
    }
    case "guests": {
      return viewer.userId === null;
    }
    case "members": {
      return viewer.userId !== null;
    }
    case "roles": {
      if (viewer.userId === null) return false;
      const held = new Set(viewer.roleIds);

      return candidate.roleIds.some(id => held.has(id));
    }
  }
};

/**
 * Ranks the applicable notices: most specific first, then higher priority,
 * then the newest start, then the higher id - a total order, so the notice
 * after a dismissal is always the same one.
 */
export const rankAnnouncements = <
  T extends Pick<AnnouncementCandidate, "id" | "priority" | "startsAt">,
>(
  items: readonly (T & { specificity: number })[],
): T[] =>
  items
    .toSorted(
      (a, b) =>
        b.specificity - a.specificity ||
        b.priority - a.priority ||
        (b.startsAt?.getTime() ?? 0) - (a.startsAt?.getTime() ?? 0) ||
        b.id - a.id,
    )
    .map(({ specificity: _, ...item }) => item as unknown as T);

/** The value for `locale`, else for the default language, else the first filled one. */
export const pickAnnouncementText = (
  value: MultiLangValue,
  locale: string,
  defaultLocale: string,
): string =>
  (
    [locale, defaultLocale]
      .map(code => value.find(item => item.languageCode === code)?.value)
      .find(text => text !== undefined && hasText(text)) ??
    value.find(item => hasText(item.value))?.value ??
    ""
  ).trim();

/**
 * Whether whoever published the notice still holds the publish right that
 * put it on this page. Delegated publication ends with the grant: a notice
 * whose publisher lost it, or was deleted, stops showing until someone with
 * the right publishes it again.
 */
const publisherStillAllowed = async (
  c: Context,
  candidate: AnnouncementCandidate,
  page: null | {
    chain: readonly string[];
    placement: RegisteredAnnouncementPlacement;
  },
  sets: Map<number, Promise<ResolvedStaffPermissionSet>>,
): Promise<boolean> => {
  const { publishedById, publisherRoleId } = candidate;
  if (publishedById === null || publisherRoleId === null) return false;

  let pending = sets.get(publishedById);
  if (!pending) {
    pending = resolveStaffPermissions(c, {
      type: "moderator",
      user: { id: publishedById, roleId: publisherRoleId },
    });
    sets.set(publishedById, pending);
  }
  const set = await pending;
  if (candidate.placement === "site") {
    return canOnSiteAnnouncements(set, "publish");
  }
  if (!page) return false;

  return candidate.targets.some(target => {
    if (target.family !== page.placement.definition.id) return false;
    const depth = page.chain.indexOf(target.resourceId);
    if (depth === -1 || (depth > 0 && !target.includeDescendants)) {
      return false;
    }

    return canOnAnnouncementTarget(set, page.placement, {
      action: "publish",
      chain: page.chain.slice(depth),
      includeDescendants: target.includeDescendants,
    });
  });
};

/**
 * Loads the candidates for a page: published, not paused or archived, not
 * ended at `now`, and either site-wide or targeting the page's resource or one
 * of its ancestors. Scheduled ones are included so the caller knows the next
 * transition. Bounded by `ANNOUNCEMENT_LIMITS.candidateMax`.
 */
export const loadAnnouncementCandidates = async (
  c: Context,
  {
    now,
    page,
  }: {
    now: Date;
    page: null | { chain: readonly string[]; family: string };
  },
): Promise<AnnouncementCandidate[]> => {
  const db = c.get("db");
  const table = core_announcements;
  const targets = core_announcements_targets;

  const active = and(
    isNotNull(table.publishedAt),
    isNull(table.archivedAt),
    isNull(table.pausedAt),
    or(isNull(table.endsAt), gt(table.endsAt, now)),
  );
  // Active scoped notices targeting the page's resource or an ancestor, by
  // the (family, resourceId) index; whether an ancestor's target includes
  // descendants is checked in memory with the ranking.
  const onPageIds = page
    ? [
        ...new Set(
          (
            await db
              .select({ id: targets.announcementId })
              .from(targets)
              .innerJoin(table, eq(table.id, targets.announcementId))
              .where(
                and(
                  active,
                  eq(targets.family, page.family),
                  inArray(targets.resourceId, [...page.chain]),
                ),
              )
              .limit(ANNOUNCEMENT_LIMITS.candidateMax)
          ).map(row => row.id),
        ),
      ]
    : [];

  const rows = await db
    .select({
      audience: table.audience,
      body: table.body,
      contentRevision: table.contentRevision,
      ctaHref: table.ctaHref,
      ctaLabel: table.ctaLabel,
      dismissible: table.dismissible,
      endsAt: table.endsAt,
      id: table.id,
      placement: table.placement,
      priority: table.priority,
      publishedById: table.publishedById,
      publisherRoleId: core_users.roleId,
      startsAt: table.startsAt,
      title: table.title,
      tone: table.tone,
    })
    .from(table)
    .leftJoin(core_users, eq(core_users.id, table.publishedById))
    .where(
      and(
        active,
        onPageIds.length > 0
          ? or(
              eq(table.placement, "site"),
              and(eq(table.placement, "scoped"), inArray(table.id, onPageIds)),
            )
          : eq(table.placement, "site"),
      ),
    )
    .orderBy(desc(table.priority), desc(table.startsAt), desc(table.id))
    .limit(ANNOUNCEMENT_LIMITS.candidateMax);
  if (rows.length === 0) return [];

  const ids = rows.map(row => row.id);
  const [targetRows, roleRows] = await Promise.all([
    db
      .select({
        announcementId: targets.announcementId,
        family: targets.family,
        includeDescendants: targets.includeDescendants,
        resourceId: targets.resourceId,
      })
      .from(targets)
      .where(inArray(targets.announcementId, ids)),
    db
      .select({
        announcementId: core_announcements_roles.announcementId,
        roleId: core_announcements_roles.roleId,
      })
      .from(core_announcements_roles)
      .where(inArray(core_announcements_roles.announcementId, ids)),
  ]);
  const targetsOf = Map.groupBy(targetRows, row => row.announcementId);
  const rolesOf = Map.groupBy(roleRows, row => row.announcementId);

  return rows.map(row => ({
    ...row,
    roleIds: (rolesOf.get(row.id) ?? []).map(role => role.roleId),
    targets: (targetsOf.get(row.id) ?? []).map(
      ({ family, includeDescendants, resourceId }) => ({
        family,
        includeDescendants,
        resourceId,
      }),
    ),
  }));
};

export interface AnnouncementDelivery {
  items: PublicAnnouncement[];
  /** When the answer changes by itself: a scheduled notice starts or a shown one ends. */
  nextTransitionAt: null | string;
  /** Whether the answer is the same for every guest, so a shared render may keep it. */
  shareable: boolean;
}

/**
 * The notices a viewer gets on a page, best first, at most
 * `ANNOUNCEMENT_LIMITS.deliveryMax`. The page context is verified on the
 * server: an unknown family, a missing resource or one hidden from the viewer
 * leaves only site-wide notices - it never widens a scoped notice.
 */
export const deliverAnnouncements = async (
  c: Context,
  {
    context,
    locale,
    now = new Date(),
  }: {
    context: AnnouncementPageContext;
    locale: string;
    now?: Date;
  },
): Promise<AnnouncementDelivery> => {
  const user = c.get("user");
  const defaultLocale = c.get("core").i18n.defaultLocale;

  let page: null | {
    chain: string[];
    family: string;
    placement: RegisteredAnnouncementPlacement;
  } = null;
  if (context.family !== null) {
    const placement = findAnnouncementPlacement(c, context.family);
    const chain = placement
      ? await placement.definition.resolveViewer(c, context.resourceId)
      : null;
    if (placement && chain && chain.length > 0) {
      page = { chain, family: context.family, placement };
    }
  }

  const candidates = await loadAnnouncementCandidates(c, { now, page });
  const actor = user ? await resolveContentAccessActor(c) : null;
  const viewer: AnnouncementViewer =
    user && actor?.kind === "member"
      ? { roleIds: actor.roleIds, userId: user.id }
      : { roleIds: [], userId: user?.id ?? null };

  const applicable = candidates
    .map(candidate => ({
      ...candidate,
      specificity: announcementSpecificity(candidate, page),
    }))
    .filter(
      candidate =>
        candidate.specificity >= 0 &&
        isInAnnouncementAudience(candidate, viewer),
    );

  const startsLater = (candidate: AnnouncementCandidate) =>
    candidate.startsAt !== null && candidate.startsAt.getTime() > now.getTime();

  let dismissed = new Map<number, number>();
  const live = applicable.filter(candidate => !startsLater(candidate));
  if (user && live.length > 0) {
    const rows = await c
      .get("db")
      .select({
        announcementId: core_announcements_dismissals.announcementId,
        contentRevision: core_announcements_dismissals.contentRevision,
      })
      .from(core_announcements_dismissals)
      .where(
        and(
          eq(core_announcements_dismissals.userId, user.id),
          inArray(
            core_announcements_dismissals.announcementId,
            live.map(candidate => candidate.id),
          ),
        ),
      );
    dismissed = new Map(
      rows.map(row => [row.announcementId, row.contentRevision]),
    );
  }

  const sets = new Map<number, Promise<ResolvedStaffPermissionSet>>();
  const items: PublicAnnouncement[] = [];
  const shown: AnnouncementCandidate[] = [];
  for (const candidate of rankAnnouncements(live)) {
    if (items.length >= ANNOUNCEMENT_LIMITS.deliveryMax) break;
    const hidden = dismissed.get(candidate.id);
    if (
      candidate.dismissible &&
      hidden !== undefined &&
      hidden >= candidate.contentRevision
    ) {
      continue;
    }
    const title = pickAnnouncementText(candidate.title, locale, defaultLocale);
    if (!title) continue;
    if (!(await publisherStillAllowed(c, candidate, page, sets))) continue;

    const ctaLabel = pickAnnouncementText(
      candidate.ctaLabel,
      locale,
      defaultLocale,
    );
    const href = candidate.ctaHref;
    items.push({
      body: pickAnnouncementText(candidate.body, locale, defaultLocale),
      contentRevision: candidate.contentRevision,
      cta:
        href && ctaLabel && isInternalAnnouncementHref(href)
          ? { href, label: ctaLabel }
          : null,
      dismissible: candidate.dismissible,
      endsAt: candidate.endsAt?.toISOString() ?? null,
      id: candidate.id,
      title,
      tone: candidate.tone,
    });
    shown.push(candidate);
  }

  const transitions = [
    ...applicable.filter(startsLater).map(candidate => candidate.startsAt),
    ...shown.map(candidate => candidate.endsAt),
  ]
    .filter((date): date is Date => date !== null)
    .map(date => date.getTime());

  return {
    items,
    nextTransitionAt:
      transitions.length > 0
        ? new Date(Math.min(...transitions)).toISOString()
        : null,
    shareable: !user,
  };
};

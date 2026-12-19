import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import type { ContentDatabase } from "../../content/server/service";
import type { AuditChanges } from "../audit/const";
import type { AnnouncementActor, AnnouncementPlacementCheck } from "./access";
import type {
  AnnouncementErrorCode,
  AnnouncementInput,
  AnnouncementStatus,
  AnnouncementTarget,
} from "./const";

import {
  core_announcements,
  core_announcements_dismissals,
  core_announcements_roles,
  core_announcements_targets,
} from "../../database/announcements";
import { core_roles } from "../../database/roles";
import {
  announcementCreatedEvent,
  announcementStatusChangedEvent,
  announcementUpdatedEvent,
} from "../../events/announcements";
import { writeAuditLog } from "../audit/write";
import { invalidatePageCacheTags } from "../page-cache";
import { checkAnnouncementPlacement } from "./access";
import {
  ANNOUNCEMENT_ERROR_CODES,
  ANNOUNCEMENTS_PAGE_CACHE_TAG,
  deriveAnnouncementStatus,
  isMaterialAnnouncementChange,
} from "./const";

export type AnnouncementRow = typeof core_announcements.$inferSelect;

/** One announcement with its placement and audience, as the ModeratorCP reads it. */
export interface AnnouncementRecord extends AnnouncementRow {
  roleIds: number[];
  targets: AnnouncementTarget[];
}

/** A refusal the routes turn into a JSON error with this status. */
export interface AnnouncementFailure {
  code: "invalid_roles" | "not_found" | AnnouncementErrorCode;
  /** The live version, after a `conflict`. */
  currentVersion?: number;
  /** Targets behind a `scope_denied` or `unknown_target`. */
  denied?: AnnouncementTarget[];
  status: 400 | 403 | 404 | 409;
}

export type AnnouncementResult<T> = { error: AnnouncementFailure } | { ok: T };

const fail = (
  status: AnnouncementFailure["status"],
  code: AnnouncementFailure["code"],
  extra: Partial<AnnouncementFailure> = {},
): { error: AnnouncementFailure } => ({ error: { code, status, ...extra } });

/** Loads announcements with their targets and roles, in the order of `ids`. */
export const loadAnnouncementRecords = async (
  db: ContentDatabase,
  ids: readonly number[],
): Promise<AnnouncementRecord[]> => {
  if (ids.length === 0) return [];
  const [rows, targets, roles] = await Promise.all([
    db
      .select()
      .from(core_announcements)
      .where(inArray(core_announcements.id, [...ids])),
    db
      .select()
      .from(core_announcements_targets)
      .where(inArray(core_announcements_targets.announcementId, [...ids])),
    db
      .select()
      .from(core_announcements_roles)
      .where(inArray(core_announcements_roles.announcementId, [...ids])),
  ]);
  const byId = new Map(rows.map(row => [row.id, row]));
  const targetsOf = Map.groupBy(targets, row => row.announcementId);
  const rolesOf = Map.groupBy(roles, row => row.announcementId);

  return ids.flatMap(id => {
    const row = byId.get(id);
    if (!row) return [];

    return [
      {
        ...row,
        roleIds: (rolesOf.get(id) ?? [])
          .map(role => role.roleId)
          .sort((a, b) => a - b),
        targets: (targetsOf.get(id) ?? [])
          .map(({ family, includeDescendants, resourceId }) => ({
            family,
            includeDescendants,
            resourceId,
          }))
          .sort(
            (a, b) =>
              a.family.localeCompare(b.family) ||
              a.resourceId.localeCompare(b.resourceId),
          ),
      },
    ];
  });
};

export const announcementStatusOf = (
  row: Pick<
    AnnouncementRow,
    "archivedAt" | "endsAt" | "pausedAt" | "publishedAt" | "startsAt"
  >,
  now = new Date(),
): AnnouncementStatus => deriveAnnouncementStatus(row, now);

const placementDenied = (
  check: AnnouncementPlacementCheck & { allowed: boolean },
): { error: AnnouncementFailure } =>
  check.unknown.length > 0
    ? fail(400, ANNOUNCEMENT_ERROR_CODES.unknownTarget, {
        denied: check.unknown,
      })
    : fail(403, ANNOUNCEMENT_ERROR_CODES.scopeDenied, {
        denied: check.denied,
      });

const assertRolesExist = async (
  db: ContentDatabase,
  roleIds: readonly number[],
): Promise<boolean> => {
  if (roleIds.length === 0) return true;
  const unique = [...new Set(roleIds)];
  const rows = await db
    .select({ id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, unique));

  return rows.length === unique.length;
};

/** Every write's after-commit work: drop cached shared pages, then tell listeners. */
const afterCommit = async (
  c: Context,
  emit: () => Promise<unknown>,
): Promise<void> => {
  try {
    await invalidatePageCacheTags([ANNOUNCEMENTS_PAGE_CACHE_TAG], {
      mode: "hard",
    });
  } catch (error) {
    await c
      .get("log")
      .warn(`[Announcements] Page cache invalidation failed: ${String(error)}`);
  }
  await emit();
};

const auditScope = (targets: readonly AnnouncementTarget[]) => {
  const [first] = targets;

  return first ? { family: first.family, id: first.resourceId } : null;
};

/** The field names an edit changed - never the copy itself, which stays on the row. */
const changedFields = (
  before: AnnouncementRecord,
  after: AnnouncementInput,
): AuditChanges => {
  const changes: AuditChanges = {};
  const text = (key: "body" | "ctaLabel" | "title") => {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changes[key] = { redacted: true };
    }
  };
  text("title");
  text("body");
  text("ctaLabel");
  const plain = [
    ["ctaHref", before.ctaHref, after.ctaHref],
    ["tone", before.tone, after.tone],
    ["dismissible", before.dismissible, after.dismissible],
    ["priority", before.priority, after.priority],
    ["audience", before.audience, after.audience],
    ["placement", before.placement, after.placement],
    ["startsAt", before.startsAt?.toISOString() ?? null, after.startsAt],
    ["endsAt", before.endsAt?.toISOString() ?? null, after.endsAt],
  ] as const;
  for (const [key, from, to] of plain) {
    const normalized =
      (key === "startsAt" || key === "endsAt") && typeof to === "string"
        ? new Date(to).toISOString()
        : to;
    if (from !== normalized) changes[key] = { from, to: normalized };
  }
  if (
    JSON.stringify(before.targets) !==
    JSON.stringify(
      after.targets.toSorted(
        (a, b) =>
          a.family.localeCompare(b.family) ||
          a.resourceId.localeCompare(b.resourceId),
      ),
    )
  ) {
    changes.targets = {
      from: before.targets.length,
      to: after.targets.length,
    };
  }
  if (
    JSON.stringify(before.roleIds) !==
    JSON.stringify([...new Set(after.roleIds)].sort((a, b) => a - b))
  ) {
    changes.roleIds = { from: before.roleIds, to: after.roleIds };
  }

  return changes;
};

const writeChildren = async (
  tx: ContentDatabase,
  id: number,
  input: AnnouncementInput,
): Promise<void> => {
  await tx
    .delete(core_announcements_targets)
    .where(eq(core_announcements_targets.announcementId, id));
  await tx
    .delete(core_announcements_roles)
    .where(eq(core_announcements_roles.announcementId, id));
  if (input.placement === "scoped" && input.targets.length > 0) {
    await tx.insert(core_announcements_targets).values(
      input.targets.map(target => ({
        announcementId: id,
        family: target.family,
        includeDescendants: target.includeDescendants,
        resourceId: target.resourceId,
      })),
    );
  }
  const roleIds = input.audience === "roles" ? [...new Set(input.roleIds)] : [];
  if (roleIds.length > 0) {
    await tx
      .insert(core_announcements_roles)
      .values(roleIds.map(roleId => ({ announcementId: id, roleId })));
  }
};

const columnsOf = (input: AnnouncementInput) => ({
  audience: input.audience,
  body: input.body.filter(item => item.value.trim() !== ""),
  ctaHref: input.ctaHref,
  ctaLabel: input.ctaHref
    ? input.ctaLabel.filter(item => item.value.trim() !== "")
    : [],
  dismissible: input.dismissible,
  endsAt: input.endsAt ? new Date(input.endsAt) : null,
  placement: input.placement,
  priority: input.priority,
  startsAt: input.startsAt ? new Date(input.startsAt) : null,
  title: input.title.filter(item => item.value.trim() !== ""),
  tone: input.tone,
});

/** Publishing now with a start in the past or none starts it now; an end must still lie ahead. */
const publishWindow = (
  input: { endsAt: Date | null; startsAt: Date | null },
  now: Date,
): null | { endsAt: Date | null; startsAt: Date } => {
  const startsAt =
    input.startsAt && input.startsAt.getTime() > now.getTime()
      ? input.startsAt
      : (input.startsAt ?? now);
  if (
    input.endsAt &&
    input.endsAt.getTime() <= Math.max(now.getTime(), startsAt.getTime())
  ) {
    return null;
  }

  return { endsAt: input.endsAt, startsAt };
};

export type AnnouncementIntent = "draft" | "publish";

/**
 * Creates an announcement as a draft or published (live now, or scheduled for
 * a future start). Managing the placement is required either way; publishing
 * also needs the publish permission on every target. A repeated `requestKey`
 * from the same author returns the first announcement instead of a second.
 */
export const createAnnouncement = async (
  c: Context,
  actor: AnnouncementActor,
  {
    input,
    intent,
    now = new Date(),
    requestKey,
  }: {
    input: AnnouncementInput;
    intent: AnnouncementIntent;
    now?: Date;
    requestKey: null | string;
  },
): Promise<AnnouncementResult<AnnouncementRecord>> => {
  const db = c.get("db");
  if (requestKey) {
    const [existing] = await db
      .select({ id: core_announcements.id })
      .from(core_announcements)
      .where(
        and(
          eq(core_announcements.authorId, actor.user.id),
          eq(core_announcements.requestKey, requestKey),
        ),
      )
      .limit(1);
    if (existing) {
      const [record] = await loadAnnouncementRecords(db, [existing.id]);
      if (record) return { ok: record };
    }
  }

  const manage = await checkAnnouncementPlacement(c, actor.set, {
    action: "manage",
    placement: input.placement,
    targets: input.targets,
  });
  if (!manage.allowed) return placementDenied(manage);
  if (intent === "publish") {
    const publish = await checkAnnouncementPlacement(c, actor.set, {
      action: "publish",
      placement: input.placement,
      targets: input.targets,
    });
    if (!publish.allowed) {
      return fail(403, ANNOUNCEMENT_ERROR_CODES.publishRequired, {
        denied: publish.denied,
      });
    }
  }
  if (
    input.audience === "roles" &&
    !(await assertRolesExist(db, input.roleIds))
  ) {
    return fail(400, "invalid_roles");
  }

  const columns = columnsOf(input);
  let window: { endsAt: Date | null; startsAt: Date | null } = columns;
  if (intent === "publish") {
    const published = publishWindow(columns, now);
    if (!published) return fail(400, ANNOUNCEMENT_ERROR_CODES.expiredNeedsEnd);
    window = published;
  }

  const id = await db.transaction(async tx => {
    const [row] = await tx
      .insert(core_announcements)
      .values({
        ...columns,
        ...window,
        authorId: actor.user.id,
        editorId: actor.user.id,
        publishedAt: intent === "publish" ? now : null,
        publishedById: intent === "publish" ? actor.user.id : null,
        requestKey,
      })
      .returning({ id: core_announcements.id });
    if (!row) throw new Error("Announcement insert returned no row.");
    await writeChildren(tx, row.id, input);
    await writeAuditLog(
      c,
      {
        action: "announcement.created",
        area: "moderator",
        metadata: { intent, placement: input.placement },
        scope: auditScope(input.targets),
        target: { id: row.id, type: "announcement" },
      },
      tx,
    );

    return row.id;
  });

  const [record] = await loadAnnouncementRecords(db, [id]);
  if (!record) return fail(404, "not_found");
  await afterCommit(c, async () => {
    const payload = {
      actorId: actor.user.id,
      announcementId: id,
      contentRevision: record.contentRevision,
      placement: record.placement,
      status: announcementStatusOf(record, now),
      targets: record.targets,
    };
    await c.get("events").emit(announcementCreatedEvent, payload);
    if (intent === "publish") {
      await c.get("events").emit(announcementStatusChangedEvent, {
        ...payload,
        action: "published",
      });
    }
  });

  return { ok: record };
};

const checkBothPlacements = async (
  c: Context,
  actor: AnnouncementActor,
  before: AnnouncementRecord,
  input: Pick<AnnouncementInput, "placement" | "targets">,
  action: "manage" | "publish",
): Promise<null | { error: AnnouncementFailure }> => {
  // The old placement is checked as it is now - a target that vanished since
  // is not the actor's to answer for - and the new one in full.
  const old = await checkAnnouncementPlacement(c, actor.set, {
    action,
    placement: before.placement,
    targets: before.targets,
  });
  if (old.denied.length > 0 || (before.placement === "site" && !old.allowed)) {
    return action === "publish"
      ? fail(403, ANNOUNCEMENT_ERROR_CODES.publishRequired, {
          denied: old.denied,
        })
      : fail(403, ANNOUNCEMENT_ERROR_CODES.scopeDenied, { denied: old.denied });
  }
  if (before.placement === "scoped" && old.resolved.length === 0) {
    // Every old target is gone: nothing proves the actor may touch it.
    if (!actor.set.root) {
      return fail(403, ANNOUNCEMENT_ERROR_CODES.scopeDenied, {
        denied: before.targets,
      });
    }
  }
  const next = await checkAnnouncementPlacement(c, actor.set, {
    action,
    placement: input.placement,
    targets: input.targets,
  });
  if (!next.allowed) {
    return action === "publish" && next.unknown.length === 0
      ? fail(403, ANNOUNCEMENT_ERROR_CODES.publishRequired, {
          denied: next.denied,
        })
      : placementDenied(next);
  }

  return null;
};

/**
 * Edits an announcement at `version`. Both the old and the new placement must
 * be the actor's to manage; once published (live, scheduled, paused or
 * expired) both need publish rights too, since the edit changes what readers
 * see. `intent: "publish"` also publishes a draft. Archived notices are
 * read-only.
 */
export const updateAnnouncement = async (
  c: Context,
  actor: AnnouncementActor,
  {
    id,
    input,
    intent,
    now = new Date(),
    version,
  }: {
    id: number;
    input: AnnouncementInput;
    intent: AnnouncementIntent;
    now?: Date;
    version: number;
  },
): Promise<AnnouncementResult<AnnouncementRecord>> => {
  const db = c.get("db");
  const [before] = await loadAnnouncementRecords(db, [id]);
  if (!before) return fail(404, "not_found");
  if (before.archivedAt) return fail(409, ANNOUNCEMENT_ERROR_CODES.archived);
  if (before.version !== version) {
    return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
      currentVersion: before.version,
    });
  }

  const published = before.publishedAt !== null;
  const manageError = await checkBothPlacements(
    c,
    actor,
    before,
    input,
    "manage",
  );
  if (manageError) return manageError;
  if (published || intent === "publish") {
    const publishError = await checkBothPlacements(
      c,
      actor,
      before,
      input,
      "publish",
    );
    if (publishError) return publishError;
  }
  if (
    input.audience === "roles" &&
    !(await assertRolesExist(db, input.roleIds))
  ) {
    return fail(400, "invalid_roles");
  }

  const columns = columnsOf(input);
  let window: { endsAt: Date | null; startsAt: Date | null } = columns;
  const publishing = !published && intent === "publish";
  if (publishing) {
    const next = publishWindow(columns, now);
    if (!next) return fail(400, ANNOUNCEMENT_ERROR_CODES.expiredNeedsEnd);
    window = next;
  } else if (published && !columns.startsAt) {
    // A published notice always has a start; clearing it means "from now".
    window = { endsAt: columns.endsAt, startsAt: before.startsAt ?? now };
  }

  const material = isMaterialAnnouncementChange(before, input);
  const changes = changedFields(before, input);
  const updated = await db.transaction(async tx => {
    const [row] = await tx
      .update(core_announcements)
      .set({
        ...columns,
        ...window,
        contentRevision: material
          ? before.contentRevision + 1
          : before.contentRevision,
        editorId: actor.user.id,
        version: before.version + 1,
        ...(publishing || published
          ? {
              publishedAt: before.publishedAt ?? now,
              publishedById: actor.user.id,
            }
          : {}),
      })
      .where(
        and(
          eq(core_announcements.id, id),
          eq(core_announcements.version, version),
        ),
      )
      .returning({ id: core_announcements.id });
    if (!row) return false;
    await writeChildren(tx, id, input);
    await writeAuditLog(
      c,
      {
        action: publishing ? "announcement.published" : "announcement.updated",
        area: "moderator",
        changes,
        metadata: { material },
        scope: auditScope(input.targets),
        target: { id, type: "announcement" },
      },
      tx,
    );

    return true;
  });
  if (!updated) {
    const [current] = await loadAnnouncementRecords(db, [id]);

    return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
      currentVersion: current?.version,
    });
  }

  const [record] = await loadAnnouncementRecords(db, [id]);
  if (!record) return fail(404, "not_found");
  await afterCommit(c, async () => {
    const payload = {
      actorId: actor.user.id,
      announcementId: id,
      contentRevision: record.contentRevision,
      placement: record.placement,
      status: announcementStatusOf(record, now),
      targets: record.targets,
    };
    await c
      .get("events")
      .emit(announcementUpdatedEvent, { ...payload, material });
    if (publishing) {
      await c.get("events").emit(announcementStatusChangedEvent, {
        ...payload,
        action: "published",
      });
    }
  });

  return { ok: record };
};

export type AnnouncementLifecycleAction =
  | "archive"
  | "pause"
  | "publish"
  | "resume";

/**
 * Publishes a draft, pauses or resumes a published notice, or archives one.
 * Pausing hides it at once; resuming an expired notice needs a new end in the
 * future. Publish, pause and resume need the publish permission on the
 * placement; archive needs the archive permission. Archiving also deletes the
 * notice's dismissals, which nothing reads any more.
 */
export const changeAnnouncementStatus = async (
  c: Context,
  actor: AnnouncementActor,
  {
    action,
    endsAt,
    id,
    now = new Date(),
    version,
  }: {
    action: AnnouncementLifecycleAction;
    endsAt?: null | string;
    id: number;
    now?: Date;
    version: number;
  },
): Promise<AnnouncementResult<AnnouncementRecord>> => {
  const db = c.get("db");
  const [before] = await loadAnnouncementRecords(db, [id]);
  if (!before) return fail(404, "not_found");
  if (before.archivedAt) return fail(409, ANNOUNCEMENT_ERROR_CODES.archived);
  if (before.version !== version) {
    return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
      currentVersion: before.version,
    });
  }

  const permission = action === "archive" ? "archive" : "publish";
  const check = await checkAnnouncementPlacement(c, actor.set, {
    action: permission,
    placement: before.placement,
    targets: before.targets,
  });
  const allowed =
    check.allowed ||
    // An archive must stay possible after a target vanished.
    (action === "archive" &&
      check.denied.length === 0 &&
      (before.placement === "site" ||
        check.resolved.length > 0 ||
        actor.set.root));
  if (!allowed) {
    return action === "archive"
      ? fail(403, ANNOUNCEMENT_ERROR_CODES.scopeDenied, {
          denied: check.denied,
        })
      : check.unknown.length > 0
        ? placementDenied(check)
        : fail(403, ANNOUNCEMENT_ERROR_CODES.publishRequired, {
            denied: check.denied,
          });
  }

  const status = announcementStatusOf(before, now);
  let set: Partial<typeof core_announcements.$inferInsert>;
  switch (action) {
    case "archive": {
      set = { archivedAt: now };
      break;
    }
    case "pause": {
      if (status !== "live" && status !== "scheduled") {
        return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
          currentVersion: before.version,
        });
      }
      set = { pausedAt: now };
      break;
    }
    case "publish": {
      if (status !== "draft") {
        return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
          currentVersion: before.version,
        });
      }
      const window = publishWindow(
        {
          endsAt:
            endsAt === undefined
              ? before.endsAt
              : endsAt
                ? new Date(endsAt)
                : null,
          startsAt: before.startsAt,
        },
        now,
      );
      if (!window) return fail(400, ANNOUNCEMENT_ERROR_CODES.expiredNeedsEnd);
      set = { ...window, publishedAt: now, publishedById: actor.user.id };
      break;
    }
    case "resume": {
      if (status !== "paused") {
        return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
          currentVersion: before.version,
        });
      }
      const nextEnd =
        endsAt === undefined ? before.endsAt : endsAt ? new Date(endsAt) : null;
      if (nextEnd && nextEnd.getTime() <= now.getTime()) {
        return fail(400, ANNOUNCEMENT_ERROR_CODES.expiredNeedsEnd);
      }
      set = { endsAt: nextEnd, pausedAt: null, publishedById: actor.user.id };
      break;
    }
  }

  const auditAction = {
    archive: "announcement.archived",
    pause: "announcement.paused",
    publish: "announcement.published",
    resume: "announcement.resumed",
  }[action];
  const done = await db.transaction(async tx => {
    const [row] = await tx
      .update(core_announcements)
      .set({ ...set, editorId: actor.user.id, version: before.version + 1 })
      .where(
        and(
          eq(core_announcements.id, id),
          eq(core_announcements.version, version),
        ),
      )
      .returning({ id: core_announcements.id });
    if (!row) return false;
    if (action === "archive") {
      await tx
        .delete(core_announcements_dismissals)
        .where(eq(core_announcements_dismissals.announcementId, id));
    }
    await writeAuditLog(
      c,
      {
        action: auditAction,
        area: "moderator",
        changes:
          set.endsAt === undefined
            ? null
            : {
                endsAt: {
                  from: before.endsAt?.toISOString() ?? null,
                  to: set.endsAt?.toISOString() ?? null,
                },
              },
        scope: auditScope(before.targets),
        target: { id, type: "announcement" },
      },
      tx,
    );

    return true;
  });
  if (!done) {
    const [current] = await loadAnnouncementRecords(db, [id]);

    return fail(409, ANNOUNCEMENT_ERROR_CODES.conflict, {
      currentVersion: current?.version,
    });
  }

  const [record] = await loadAnnouncementRecords(db, [id]);
  if (!record) return fail(404, "not_found");
  const eventAction = {
    archive: "archived",
    pause: "paused",
    publish: "published",
    resume: "resumed",
  } as const;
  await afterCommit(c, async () => {
    await c.get("events").emit(announcementStatusChangedEvent, {
      action: eventAction[action],
      actorId: actor.user.id,
      announcementId: id,
      contentRevision: record.contentRevision,
      placement: record.placement,
      status: announcementStatusOf(record, now),
      targets: record.targets,
    });
  });

  return { ok: record };
};

/**
 * Records that a member dismissed revision `contentRevision` of a notice. A
 * later material edit raises the revision and shows the notice once more.
 */
export const dismissAnnouncement = async (
  c: Context,
  {
    contentRevision,
    id,
    userId,
  }: { contentRevision: number; id: number; userId: number },
): Promise<AnnouncementResult<{ id: number }>> => {
  const db = c.get("db");
  const [row] = await db
    .select({
      archivedAt: core_announcements.archivedAt,
      contentRevision: core_announcements.contentRevision,
      dismissible: core_announcements.dismissible,
      publishedAt: core_announcements.publishedAt,
    })
    .from(core_announcements)
    .where(eq(core_announcements.id, id))
    .limit(1);
  if (!row?.publishedAt || row.archivedAt) return fail(404, "not_found");
  if (!row.dismissible) {
    return fail(400, ANNOUNCEMENT_ERROR_CODES.notDismissible);
  }
  // Never record a revision newer than the one that exists.
  const revision = Math.min(contentRevision, row.contentRevision);
  await db
    .insert(core_announcements_dismissals)
    .values({ announcementId: id, contentRevision: revision, userId })
    .onConflictDoUpdate({
      set: { contentRevision: revision, dismissedAt: new Date() },
      target: [
        core_announcements_dismissals.userId,
        core_announcements_dismissals.announcementId,
      ],
    });

  return { ok: { id } };
};

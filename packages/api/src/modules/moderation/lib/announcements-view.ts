import type { Context } from "hono";
import type { z } from "@hono/zod-openapi";

import type { AnnouncementActor } from "@/lib/announcements/access";
import type { AnnouncementRecord } from "@/lib/announcements/service";
import type { ResolvedStaffPermissionSet } from "@/lib/permission-staff";

import { inArray } from "drizzle-orm";

import { core_users } from "@/database/users";
import {
  canOnAnnouncementTarget,
  canOnSiteAnnouncements,
} from "@/lib/announcements/access";
import { findAnnouncementPlacement } from "@/lib/announcements/placements";
import { announcementStatusOf } from "@/lib/announcements/service";
import { resolveStaffPermissions } from "@/lib/check-staff-permission";

import type { announcementViewSchema } from "../announcements.schema";

import { loadReportPeople } from "./people";

type AnnouncementView = z.output<typeof announcementViewSchema>;

/** Labels of every target, one `find` per family. A vanished resource keeps a `null` label. */
const loadTargetLabels = async (
  c: Context,
  records: readonly AnnouncementRecord[],
) => {
  const ids = new Map<string, Set<string>>();
  for (const record of records) {
    for (const target of record.targets) {
      const set = ids.get(target.family) ?? new Set<string>();
      set.add(target.resourceId);
      ids.set(target.family, set);
    }
  }

  const labels = new Map<
    string,
    { chain: string[]; context: string[]; label: string }
  >();
  for (const [family, set] of ids) {
    const placement = findAnnouncementPlacement(c, family);
    if (!placement) continue;
    for (const resource of await placement.definition.find(c, [...set])) {
      labels.set(`${family}|${resource.id}`, resource);
    }
  }

  return labels;
};

/**
 * Whether each publisher still holds the publish right of their notice's
 * placement. One permission resolution per distinct publisher.
 */
const loadPublisherSets = async (
  c: Context,
  records: readonly AnnouncementRecord[],
): Promise<Map<number, ResolvedStaffPermissionSet>> => {
  const ids = [
    ...new Set(
      records.flatMap(record =>
        record.publishedById === null ? [] : [record.publishedById],
      ),
    ),
  ];
  if (ids.length === 0) return new Map();
  const users = await c
    .get("db")
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(inArray(core_users.id, ids));

  return new Map(
    await Promise.all(
      users.map(
        async user =>
          [
            user.id,
            await resolveStaffPermissions(c, { type: "moderator", user }),
          ] as const,
      ),
    ),
  );
};

/**
 * Serializes announcements for the ModeratorCP: target labels, people, the
 * derived status and what this moderator may do with each one.
 */
export const serializeAnnouncements = async (
  c: Context,
  actor: AnnouncementActor,
  records: readonly AnnouncementRecord[],
  now = new Date(),
): Promise<AnnouncementView[]> => {
  const [labels, people, publishers] = await Promise.all([
    loadTargetLabels(c, records),
    loadReportPeople(
      c,
      records.flatMap(record =>
        [record.authorId, record.editorId].filter(
          (id): id is number => id !== null,
        ),
      ),
    ),
    loadPublisherSets(c, records),
  ]);

  return records.map(record => {
      const status = announcementStatusOf(record, now);
      // In memory, from the labels loaded once for the whole page. Targets
      // that vanished are left out, as the write checks leave them out.
      const check = (action: "archive" | "manage" | "publish") => {
        if (record.placement === "site") {
          return canOnSiteAnnouncements(actor.set, action);
        }
        const known = record.targets.flatMap(target => {
          const placement = findAnnouncementPlacement(c, target.family);
          const resource = labels.get(`${target.family}|${target.resourceId}`);

          return placement && resource ? [{ placement, resource, target }] : [];
        });
        if (known.length === 0) return actor.set.root;

        return known.every(({ placement, resource, target }) =>
          canOnAnnouncementTarget(actor.set, placement, {
            action,
            chain: resource.chain,
            includeDescendants: target.includeDescendants,
          }),
        );
      };
      const manage = check("manage");
      const publish = check("publish");
      const archive = check("archive");
      const published = record.publishedAt !== null;
      const edit =
        status !== "archived" && manage && (!published || publish);
      const reason =
        status === "archived"
          ? "archived"
          : !manage
            ? "scope_denied"
            : published && !publish
              ? "publish_required"
              : null;

      const publisher =
        record.publishedById === null
          ? undefined
          : publishers.get(record.publishedById);
      const publisherValid =
        !published ||
        (publisher !== undefined &&
          (record.placement === "site"
            ? canOnSiteAnnouncements(publisher, "publish")
            : record.targets.some(target => {
                const placement = findAnnouncementPlacement(c, target.family);
                const resource = labels.get(
                  `${target.family}|${target.resourceId}`,
                );

                return (
                  placement !== undefined &&
                  resource !== undefined &&
                  canOnAnnouncementTarget(publisher, placement, {
                    action: "publish",
                    chain: resource.chain,
                    includeDescendants: target.includeDescendants,
                  })
                );
              })));

      return {
        archivedAt: record.archivedAt?.toISOString() ?? null,
        audience: record.audience,
        author:
          record.authorId === null
            ? null
            : (people.get(record.authorId) ?? null),
        body: record.body,
        contentRevision: record.contentRevision,
        createdAt: record.createdAt.toISOString(),
        ctaHref: record.ctaHref,
        ctaLabel: record.ctaLabel,
        dismissible: record.dismissible,
        editor:
          record.editorId === null
            ? null
            : (people.get(record.editorId) ?? null),
        endsAt: record.endsAt?.toISOString() ?? null,
        id: record.id,
        pausedAt: record.pausedAt?.toISOString() ?? null,
        permissions: {
          archive: status !== "archived" && archive,
          edit,
          publish: status !== "archived" && publish,
          reason,
        },
        placement: record.placement,
        priority: record.priority,
        publishedAt: record.publishedAt?.toISOString() ?? null,
        publisherValid,
        roleIds: record.roleIds,
        startsAt: record.startsAt?.toISOString() ?? null,
        status,
        targets: record.targets.map(target => {
          const resource = labels.get(`${target.family}|${target.resourceId}`);

          return {
            ...target,
            context: resource?.context ?? [],
            label: resource?.label ?? null,
          };
        }),
        title: record.title,
        tone: record.tone,
        updatedAt: record.updatedAt.toISOString(),
        version: record.version,
      };
  });
};

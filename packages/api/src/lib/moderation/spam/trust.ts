import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { defineCacheEntry } from "@/builders";
import { contentDefinitionOf } from "@/content/server/model";
import { manifest } from "@/manifest";

import {
  getStaffFlags,
  resolveStaffPermissions,
} from "../../check-staff-permission";
import { hasStaffPermission } from "../../staff-permission";
import { loadSpamSettings } from "./settings";

/** The member the content filters judge. */
export interface FilterMember {
  createdAt: Date;
  id: number;
  roleId: number;
}

/**
 * Whether a member has enough published posts. Only a `true` answer is
 * cached, for a day: it never turns false again.
 */
const approvedPostsCache = defineCacheEntry({
  name: "moderation.spam.approved-posts",
  version: 1,
  key: (userId: number, needed: number) => [userId, needed],
  schema: z.boolean(),
  ttlSeconds: 24 * 60 * 60,
});

const hasApprovedPosts = async (
  c: Context,
  userId: number,
  needed: number,
): Promise<boolean> => {
  if (needed <= 0) return true;
  const entry = c.get("cache").entry(approvedPostsCache, userId, needed);
  if ((await entry.get()) === true) return true;

  let total = 0;
  for (const { model } of c.get("core")?.contentModels ?? []) {
    const definition = contentDefinitionOf(model);
    const owner = definition.publicWrite.ownerField;
    if (!definition.publicWrite.enabled || owner === null) continue;
    const columns = model.columns as Record<string, PgColumn | undefined>;
    const ownerColumn = columns[owner];
    const status = columns.status;
    if (!ownerColumn || !status) continue;
    const table: PgTable = model.table;

    // Sequential, so enough posts in one type ends the count early.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const [row] = await c
      .get("db")
      .select({ value: count() })
      .from(table)
      .where(and(eq(ownerColumn, userId), eq(status, "published")));
    total += row?.value ?? 0;
    if (total >= needed) break;
  }

  const trusted = total >= needed;
  if (trusted) await entry.set(true).catch(() => undefined);

  return trusted;
};

/**
 * Staff who may post past the content filters: moderators with
 * `content_filters.can_bypass` and every administrator. Server-only.
 */
export const canBypassContentFilters = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<boolean> => {
  const moderator = await resolveStaffPermissions(c, {
    type: "moderator",
    user,
  });
  if (
    hasStaffPermission(moderator, {
      module: "content_filters",
      permission: "can_bypass",
      plugin: manifest.id,
    })
  ) {
    return true;
  }

  return (await getStaffFlags(c, user)).isAdmin;
};

/**
 * Whether the member is past the trust threshold of AdminCP → Moderation →
 * Spam: old enough and with enough published posts. Staff always are.
 * Server-only.
 */
export const isTrustedMember = async (
  c: Context,
  member: FilterMember,
): Promise<boolean> => {
  const flags = await getStaffFlags(c, member);
  if (flags.isAdmin || flags.isModerator) return true;

  const settings = await loadSpamSettings(c);
  const ageHours = (Date.now() - member.createdAt.getTime()) / 3_600_000;
  if (ageHours < settings.minAccountAgeHours) return false;

  return await hasApprovedPosts(c, member.id, settings.minApprovedPosts);
};

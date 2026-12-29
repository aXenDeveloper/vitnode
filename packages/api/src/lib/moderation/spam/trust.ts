import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { defineCacheEntry } from "@/builders";
import { contentDefinitionOf } from "@/content/server/model";

import { getStaffFlags } from "../../check-staff-permission";
import { loadUserRoles } from "../../user-roles";
import { NEW_MEMBER_TRUST } from "./const";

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
  key: (userId: number) => [userId, NEW_MEMBER_TRUST.minApprovedPosts],
  schema: z.boolean(),
  ttlSeconds: 24 * 60 * 60,
});

const hasApprovedPosts = async (
  c: Context,
  userId: number,
): Promise<boolean> => {
  const needed = NEW_MEMBER_TRUST.minApprovedPosts;
  const entry = c.get("cache").entry(approvedPostsCache, userId);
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
    const rows = await c
      .get("db")
      .select({ owner: ownerColumn })
      .from(table)
      .where(and(eq(ownerColumn, userId), eq(status, "published")))
      .limit(needed - total);
    total += rows.length;
    if (total >= needed) break;
  }

  const trusted = total >= needed;
  if (trusted) await entry.set(true).catch(() => undefined);

  return trusted;
};

/**
 * Whether the word filter leaves a member alone: one of their roles has
 * `bypassWordFilter` on. Off for every role by default, staff included.
 * Server-only.
 */
export const skipsWordFilter = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<boolean> =>
  (await loadUserRoles(c, user)).some(role => role.bypassWordFilter);

/**
 * Whether the member is past {@link NEW_MEMBER_TRUST}: old enough and with
 * enough published posts. Staff always are. Server-only.
 */
export const isTrustedMember = async (
  c: Context,
  member: FilterMember,
): Promise<boolean> => {
  const flags = await getStaffFlags(c, member);
  if (flags.isAdmin || flags.isModerator) return true;

  const ageHours = (Date.now() - member.createdAt.getTime()) / 3_600_000;
  if (ageHours < NEW_MEMBER_TRUST.minAccountAgeHours) return false;

  return await hasApprovedPosts(c, member.id);
};

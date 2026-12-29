import type { Context } from "hono";

import { eq, gt, isNull, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { BanRule, BanStage, BanSubject } from "@/lib/moderation/bans";

import { core_moderation_bans } from "@/database/bans";
import { core_users } from "@/database/users";
import { runAfterResponse } from "@/lib/after-response";
import { defineCacheEntry } from "@/lib/cache-entry";
import { getStaffFlags } from "@/lib/check-staff-permission";
import { describeError } from "@/lib/error-details";
import {
  BAN_KINDS,
  BAN_SCOPES,
  BANNED_ERROR,
  findMatchingBan,
} from "@/lib/moderation/bans";
import { manifest } from "@/manifest";

/**
 * Every ban entry that had not expired when it was loaded. Dropped by
 * {@link forgetBanList} on every admin or moderator write, so the TTL only
 * bounds how long another instance without a shared cache lags behind.
 */
const banListCache = defineCacheEntry({
  name: "moderation.bans",
  pluginId: manifest.id,
  version: 1,
  schema: z.array(
    z.object({
      expiresAt: z.iso.datetime().nullable(),
      id: z.number().int(),
      kind: z.enum(BAN_KINDS),
      scope: z.enum(BAN_SCOPES),
      value: z.string(),
    }),
  ),
  ttlSeconds: 300,
});

/** Every ban entry not expired at `now`, straight from the database. Server-only. */
export const loadActiveBans = async (
  c: Context,
  now: Date,
): Promise<BanRule[]> => {
  const table = core_moderation_bans;

  return await c
    .get("db")
    .select({
      expiresAt: table.expiresAt,
      id: table.id,
      kind: table.kind,
      scope: table.scope,
      value: table.value,
    })
    .from(table)
    .where(or(isNull(table.expiresAt), gt(table.expiresAt, now)));
};

const activeBanRules = async (c: Context, now: Date): Promise<BanRule[]> => {
  const rows = await c
    .get("cache")
    .entry(banListCache)
    .remember(async () =>
      (await loadActiveBans(c, now)).map(rule => ({
        ...rule,
        expiresAt: rule.expiresAt?.toISOString() ?? null,
      })),
    );

  return rows.map(row => ({
    ...row,
    expiresAt: row.expiresAt ? new Date(row.expiresAt) : null,
  }));
};

/** Drops the cached ban list, so a new or deleted entry applies on the next request. */
export const forgetBanList = async (c: Context): Promise<void> => {
  await c.get("cache").entry(banListCache).delete();
};

const recordBanHit = (c: Context, banId: number): void => {
  const task = (async () => {
    const table = core_moderation_bans;
    await c
      .get("db")
      .update(table)
      .set({ hits: sql`${table.hits} + 1`, lastHitAt: new Date() })
      .where(eq(table.id, banId));
  })().catch(async (error: unknown) => {
    await c
      .get("log")
      .error(`Could not count a hit of ban ${banId}: ${describeError(error)}`);
  });
  runAfterResponse(c, task);
};

/**
 * Whether IP bans skip this member: staff with an AdminCP session, or anyone
 * holding admin permissions, so an admin who bans their own office IP can
 * still sign in and undo it. Email bans still apply.
 */
const isExemptFromIpBans = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<boolean> => {
  if (c.get("admin")) return true;
  const flags = await getStaffFlags(c, user);

  return flags.isAdmin;
};

const findBan = async (
  c: Context,
  subject: BanSubject,
  stage: BanStage,
): Promise<BanRule | null> => {
  if (!subject.email && !subject.ip) return null;
  const now = new Date();
  // Like the offline-site guard, a list that fails to load blocks nobody:
  // one broken lookup must not take sign-in and every write down with it.
  const rules = await activeBanRules(c, now).catch(async (error: unknown) => {
    await c.var.log
      ?.error(`Could not load the ban list: ${describeError(error)}`)
      .catch(() => undefined);

    return [];
  });

  return findMatchingBan(rules, subject, stage, now);
};

/**
 * Throws `403 { error: "banned" }` when the ban list blocks this request.
 * `ip` defaults to the client IP; pass `user` to apply the staff exemption
 * from IP bans ({@link isExemptFromIpBans}). Server-only.
 *
 * @throws `HTTPException(403)` on a ban hit.
 */
export const assertNotBanned = async (
  c: Context,
  {
    email,
    ip = c.get("ipAddress"),
    stage,
    user,
  }: BanSubject & {
    stage: BanStage;
    user?: null | { id: number; roleId: number };
  },
): Promise<void> => {
  let ban = await findBan(c, { email, ip }, stage);
  if (ban?.kind === "ip" && user && (await isExemptFromIpBans(c, user))) {
    ban = await findBan(c, { email }, stage);
  }
  if (!ban) return;

  recordBanHit(c, ban.id);
  throw new HTTPException(403, {
    res: Response.json({ error: BANNED_ERROR }, { status: 403 }),
  });
};

/**
 * The sign-in check: throws `403 { error: "banned" }` when the member's email
 * or the client IP is banned with `scope: "all"`. `SessionModel` runs it
 * before every member session it starts, so password, passkey and SSO
 * sign-ins all pass through it. Server-only.
 *
 * @throws `HTTPException(403)` on a ban hit.
 */
export const assertMayStartSession = async (
  c: Context,
  userId: number,
): Promise<void> => {
  const [user] = await c
    .get("db")
    .select({
      email: core_users.email,
      id: core_users.id,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) return;

  await assertNotBanned(c, { email: user.email, stage: "sign_in", user });
};

/**
 * Every active ban entry matching a member's email or registration IP, for
 * the AdminCP user screen. Counts no hits. Server-only.
 */
export const listBansMatchingUser = async (
  c: Context,
  userId: number,
): Promise<BanRule[]> => {
  const [user] = await c
    .get("db")
    .select({ email: core_users.email, ipAddress: core_users.ipAddress })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) return [];

  const now = new Date();
  const rules = await activeBanRules(c, now);
  const subject = { email: user.email, ip: user.ipAddress };

  return rules.filter(
    rule => findMatchingBan([rule], subject, "sign_up", now) !== null,
  );
};

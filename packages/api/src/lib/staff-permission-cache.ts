import type { Context } from "hono";

import { randomUUID } from "node:crypto";

import { cacheStore } from "@/lib/cache";
import { forgetUserRoles } from "@/lib/user-roles";

import type {
  PermissionStaffType,
  ResolvedStaffPermissionSet,
} from "./permission-staff";

export const STAFF_PERMISSIONS_CACHE_TTL_SECONDS = 60;

const EPOCH_KEY = "staff-permissions:epoch";

export const STAFF_TYPES = ["admin", "moderator"] as const;

interface RequestStaffMemo {
  epoch?: Promise<string>;
  pending: Map<string, Promise<ResolvedStaffPermissionSet>>;
  sets: Map<string, ResolvedStaffPermissionSet>;
}

// Per request, keyed by the Hono context so it dies with the request. Live
// (database) and cached answers are kept apart: a live check only reuses a live
// answer and a cached check only a cached one, so the memo never changes which
// source a check trusts. Cleared by every invalidation below, so a request that
// changes permissions and then checks them again sees the change.
const requestMemos = new WeakMap<Context, RequestStaffMemo>();

const memoOf = (c: Context): RequestStaffMemo => {
  let memo = requestMemos.get(c);
  if (!memo) {
    memo = { pending: new Map(), sets: new Map() };
    requestMemos.set(c, memo);
  }

  return memo;
};

const memoKey = (
  { type, userId }: { type: PermissionStaffType; userId: number },
  live: boolean,
): string => `${live ? "live" : "cached"}:${type}:${userId}`;

export const forgetRequestStaffPermissions = (c: Context): void => {
  requestMemos.delete(c);
  // Role ids and settings change with the same writes that change staff
  // permissions (role edits, role assignments), so they are dropped together.
  forgetUserRoles(c);
};

export const readRequestStaffPermissions = (
  c: Context,
  args: { type: PermissionStaffType; userId: number },
  { live = false }: { live?: boolean } = {},
): null | ResolvedStaffPermissionSet =>
  requestMemos.get(c)?.sets.get(memoKey(args, live)) ?? null;

export const rememberRequestStaffPermissions = (
  c: Context,
  args: { type: PermissionStaffType; userId: number },
  set: ResolvedStaffPermissionSet,
  { live }: { live: boolean },
): void => {
  memoOf(c).sets.set(memoKey(args, live), set);
};

/** Coalesce concurrent checks on a cold cache. Live session checks stay separate. */
export const resolveRequestStaffPermissions = async (
  c: Context,
  args: { type: PermissionStaffType; userId: number },
  load: () => Promise<ResolvedStaffPermissionSet>,
) => {
  const memo = memoOf(c);
  const key = memoKey(args, false);
  const known = memo.sets.get(key);
  if (known) return known;
  const pending = memo.pending.get(key);
  if (pending) return await pending;
  const result = load();
  memo.pending.set(key, result);
  try {
    const value = await result;
    // Invalidation can replace the whole memo while the database is reading.
    if (memo.pending.get(key) === result) memo.sets.set(key, value);
    return value;
  } finally {
    if (memo.pending.get(key) === result) memo.pending.delete(key);
  }
};

const fetchEpoch = async (c: Context): Promise<string> =>
  (await cacheStore(c).getSystem<string>(EPOCH_KEY)) ?? "0";

// The memo holds the promise, set before awaiting, so an invalidation that
// lands while the read is in flight clears it and the next read starts over.
export const readStaffPermissionsGeneration = async (
  c: Context,
): Promise<string> => {
  const memo = memoOf(c);
  memo.epoch ??= fetchEpoch(c);

  return await memo.epoch;
};

const permissionsKey = (
  epoch: string,
  { type, userId }: { type: PermissionStaffType; userId: number },
): string => `staff-permissions:v3:${epoch}:${type}:${userId}`;

/** The cached resolution, or `null` on a miss, without Redis, or on error. */
export const readStaffPermissions = async (
  c: Context,
  args: { type: PermissionStaffType; userId: number },
): Promise<null | ResolvedStaffPermissionSet> =>
  await cacheStore(c).getSystem<ResolvedStaffPermissionSet>(
    permissionsKey(await readStaffPermissionsGeneration(c), args),
  );

export const writeStaffPermissionsInGeneration = async (
  c: Context,
  epoch: string,
  args: { type: PermissionStaffType; userId: number },
  value: ResolvedStaffPermissionSet,
): Promise<void> => {
  await cacheStore(c).setSystem(
    permissionsKey(epoch, args),
    value,
    STAFF_PERMISSIONS_CACHE_TTL_SECONDS,
  );
};

/** Stores one resolution for {@link STAFF_PERMISSIONS_CACHE_TTL_SECONDS}. */
export const writeStaffPermissions = async (
  c: Context,
  args: { type: PermissionStaffType; userId: number },
  value: ResolvedStaffPermissionSet,
): Promise<void> => {
  await writeStaffPermissionsInGeneration(
    c,
    await readStaffPermissionsGeneration(c),
    args,
    value,
  );
};

export interface CachedStaffPermissionsOfUser {
  sets: Record<PermissionStaffType, null | ResolvedStaffPermissionSet>;
  write: (
    type: PermissionStaffType,
    value: ResolvedStaffPermissionSet,
  ) => Promise<void>;
}

export const readStaffPermissionsOfUser = async (
  c: Context,
  userId: number,
): Promise<CachedStaffPermissionsOfUser> => {
  const epoch = await readStaffPermissionsGeneration(c);
  const [admin = null, moderator = null] = await cacheStore(
    c,
  ).getSystemMany<ResolvedStaffPermissionSet>([
    permissionsKey(epoch, { type: "admin", userId }),
    permissionsKey(epoch, { type: "moderator", userId }),
  ]);

  return {
    sets: { admin, moderator },
    write: async (type, value) => {
      await writeStaffPermissionsInGeneration(
        c,
        epoch,
        { type, userId },
        value,
      );
    },
  };
};

/**
 * Expires **every** cached permission set, for every user, at once.
 *
 * Every staff change goes through here, a single user's included. Moving the
 * generation is one write, and it cannot lose a race the way a delete does: a
 * request that read the old grants before the change committed writes them
 * under the old generation, where nobody reads any more. The orphaned entries
 * fall out on their own TTL.
 *
 * The new stamp is a random id rather than a timestamp. Two app instances with
 * skewed clocks could otherwise write a *lower* stamp than the one already
 * stored, pointing new reads back at a generation whose stale entries are still
 * alive.
 */
export const invalidateAllStaffPermissions = async (
  c: Context,
): Promise<void> => {
  forgetRequestStaffPermissions(c);
  await cacheStore(c).setSystem(EPOCH_KEY, randomUUID());
};

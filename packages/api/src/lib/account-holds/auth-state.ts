import type { Context } from "hono";

import { and, eq, gt, isNull, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { core_user_account_holds } from "@/database/account-holds";
import { core_users, type MfaRotationState } from "@/database/users";

type Db = Omit<Context["var"]["db"], "$client">;

/**
 * What a sign-in, a recovery link or an open session was built on, so it can
 * be refused once a hold came in between - even one that is over by now.
 */
export interface AuthProof {
  /**
   * When an anonymous flow began (an SSO round trip, a passkey challenge): the
   * member was not known yet, so there was no revision to remember.
   */
  issuedAt?: Date;
  /** `core_users.authRevision` when the flow learned who the member is. */
  revision?: number;
}

/**
 * The account may not authenticate, or the proof is older than a hold. A plain
 * `403` with no body - the answer to a wrong password - so nothing tells a
 * visitor who has not proved the account is theirs that there is a hold.
 */
export class AccountHeldError extends HTTPException {
  constructor() {
    super(403);
    this.name = "AccountHeldError";
  }
}

export const ACCOUNT_ON_HOLD = "account_on_hold";

/**
 * What a sign-in route answers with `403` to a member on hold who proved the
 * account is theirs. It says that there is a hold and nothing else: no reason,
 * note, date or staff name.
 */
export const zodAccountOnHold = z.object({ error: z.literal(ACCOUNT_ON_HOLD) });

export const ACCOUNT_ON_HOLD_BODY: z.infer<typeof zodAccountOnHold> = {
  error: ACCOUNT_ON_HOLD,
};

/**
 * The same refusal, for a visitor who proved the account is theirs: the right
 * password, a verified passkey or a connected provider account. Only the public
 * sign-in routes tell the two apart, through {@link unlessOnHold}; anywhere
 * else it stays the plain `403`.
 */
export class AccountOnHoldError extends AccountHeldError {
  constructor() {
    super();
    this.name = "AccountOnHoldError";
  }
}

/**
 * Runs one step of a public sign-in. `null` when the member proved who they are
 * and the account is on hold: answer with {@link ACCOUNT_ON_HOLD_BODY}.
 */
export const unlessOnHold = async <T>(step: Promise<T>): Promise<null | T> => {
  try {
    return await step;
  } catch (error) {
    if (error instanceof AccountOnHoldError) return null;
    throw error;
  }
};

/**
 * Holds that were in force at `since` or began after it. With the current time
 * that is every active hold.
 */
export const holdInForceSince = (since: Date) =>
  and(
    or(
      isNull(core_user_account_holds.releasedAt),
      gt(core_user_account_holds.releasedAt, since),
    ),
    or(
      isNull(core_user_account_holds.expiresAt),
      gt(core_user_account_holds.expiresAt, since),
    ),
  );

/** Whether a hold keeps the account from authenticating right now. */
export const isAccountHeld = async (
  db: Pick<Db, "select">,
  userId: number,
  since: Date = new Date(),
): Promise<boolean> => {
  const [hold] = await db
    .select({ id: core_user_account_holds.id })
    .from(core_user_account_holds)
    .where(
      and(eq(core_user_account_holds.userId, userId), holdInForceSince(since)),
    )
    .limit(1);

  return hold !== undefined;
};

// The member a request acts for is learned deep inside a flow and checked again
// at its end, several calls later. Kept per request, so no step in between can
// forget to pass it on.
const proofs = new WeakMap<Context, Map<number, AuthProof>>();

const oldest = <T extends Date | number>(
  a: T | undefined,
  b: T | undefined,
): T | undefined => {
  if (a === undefined || b === undefined) return a ?? b;

  return a <= b ? a : b;
};

/**
 * Remembers what this request's authentication of `userId` rests on. The oldest
 * value wins, whatever the order: neither a later step nor an open session of
 * the same member refreshes a stale link or challenge.
 */
export const bindAuthProof = (
  c: Context,
  userId: number,
  proof: AuthProof,
): void => {
  const byUser = proofs.get(c) ?? new Map<number, AuthProof>();
  proofs.set(c, byUser);
  const known = byUser.get(userId);
  byUser.set(userId, {
    issuedAt: oldest(known?.issuedAt, proof.issuedAt),
    revision: oldest(known?.revision, proof.revision),
  });
};

const fitsProof = async (
  c: Context,
  db: Pick<Db, "select">,
  userId: number,
  revision: number,
): Promise<boolean> => {
  const proof = proofs.get(c)?.get(userId);
  if (proof?.revision !== undefined && proof.revision !== revision) {
    return false;
  }
  const now = new Date();
  const since = proof?.issuedAt && proof.issuedAt < now ? proof.issuedAt : now;

  return !(await isAccountHeld(db, userId, since));
};

/** What the account's own row says about signing in. */
export interface AccountAuthState {
  /** Set for an account whose authenticator was imported. */
  mfaRotationState: MfaRotationState | null;
  revision: number;
}

const authStateColumns = {
  mfaRotationState: core_users.mfaRotationState,
  revision: core_users.authRevision,
};

/** {@link assertCanAuthenticate}, with the rest of what the row says. */
export const readEligibleAccount = async (
  c: Context,
  userId: number,
): Promise<AccountAuthState> => {
  const db = c.get("db");
  const [user] = await db
    .select(authStateColumns)
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  const state = user ?? { mfaRotationState: null, revision: 0 };
  if (!(await fitsProof(c, db, userId, state.revision))) {
    throw new AccountHeldError();
  }
  if (user) bindAuthProof(c, userId, { revision: state.revision });

  return state;
};

/**
 * The early check, before a flow does anything visible: refuses a held account
 * and a proof older than a hold, and binds the current revision when the flow
 * brought none. {@link lockEligibleAccount} decides for good.
 *
 * @returns the revision the flow is bound to - what a token minted for it must
 * carry, never one read later.
 * @throws {AccountHeldError}
 */
export const assertCanAuthenticate = async (
  c: Context,
  userId: number,
): Promise<number> => (await readEligibleAccount(c, userId)).revision;

/**
 * {@link assertCanAuthenticate} for a visitor who already proved the account is
 * theirs, so the refusal may name the hold. A sign-in that is only older than a
 * hold which is over by now still gets the plain one: starting again works.
 *
 * @throws {AccountOnHoldError} The account is on hold right now.
 * @throws {AccountHeldError}
 */
export const assertProvenMemberCanAuthenticate = async (
  c: Context,
  userId: number,
): Promise<number> => {
  try {
    return await assertCanAuthenticate(c, userId);
  } catch (error) {
    if (
      error instanceof AccountHeldError &&
      (await isAccountHeld(c.get("db"), userId))
    ) {
      throw new AccountOnHoldError();
    }
    throw error;
  }
};

/** {@link lockEligibleAccount}, with the rest of what the locked row says. */
export const lockEligibleAccountState = async (
  c: Context,
  tx: Db,
  userId: number,
): Promise<AccountAuthState> => {
  const [user] = await tx
    .select(authStateColumns)
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
  if (!user) throw new AccountHeldError();
  if (!(await fitsProof(c, tx, userId, user.revision))) {
    throw new AccountHeldError();
  }

  return user;
};

/**
 * Locks the account's row and refuses it when it is held or this request's
 * proof no longer fits. Call it first in the transaction that writes a session
 * or a credential: placing a hold takes the same lock, so either the write
 * commits before and the hold revokes it, or it never happens.
 *
 * @returns the account's current revision.
 * @throws {AccountHeldError} Also for an account that no longer exists.
 */
export const lockEligibleAccount = async (
  c: Context,
  tx: Db,
  userId: number,
): Promise<number> => (await lockEligibleAccountState(c, tx, userId)).revision;

/**
 * {@link lockEligibleAccount} for the transaction that writes a session, of
 * either kind and whatever signed the member in: also refuses an account whose
 * imported authenticator isn't replaced yet, even when the authenticator itself
 * is missing.
 *
 * @throws {HTTPException} 403
 */
export const lockAccountForSession = async (
  c: Context,
  tx: Db,
  userId: number,
): Promise<void> => {
  const { mfaRotationState } = await lockEligibleAccountState(c, tx, userId);
  if (mfaRotationState === "required") throw new HTTPException(403);
};

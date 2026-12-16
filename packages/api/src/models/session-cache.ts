import type { getUserById } from "./user/get-user-by-id";

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getUserById>>>;

export const SESSION_CACHE_TTL_SECONDS = 60;

export const sessionCacheKey = (
  hashedToken: string,
  deviceId: number,
): string => `session:user:${deviceId}:${hashedToken}`;

/**
 * Versioned: an entry written before the absolute cap carried no creation or
 * last-authentication time, so it must never be read as the new shape.
 */
export const adminSessionCacheKey = (
  hashedToken: string,
  deviceId: number,
): string => `session:admin:v2:${deviceId}:${hashedToken}`;

export const sessionCacheTtl = (expiresAt: Date): number =>
  Math.min(
    SESSION_CACHE_TTL_SECONDS,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );

export const reviveSessionUser = (user: SessionUser): SessionUser => ({
  ...user,
  createdAt: new Date(user.createdAt),
  birthday: user.birthday ? new Date(user.birthday) : null,
});

/**
 * One resolved AdminCP session. Server-only: `id` is the row id, never sent
 * to a browser.
 */
export interface AdminSession {
  createdAt: Date;
  deviceId: number;
  /** The stored expiry; {@link adminSessionEnd} gives the effective one. */
  expiresAt: Date;
  id: number;
  lastAuthenticatedAt: Date | null;
  lastSeen: Date;
  user: SessionUser;
}

const reviveDate = (value: unknown): Date | null =>
  value === null || value === undefined ? null : new Date(value as string);

/**
 * Turns a cached entry back into an {@link AdminSession}, or `null` for an
 * entry of another shape, which is then resolved from the database again.
 */
export const reviveAdminSession = (
  session: AdminSession,
): AdminSession | null => {
  const createdAt = reviveDate(session.createdAt);
  const lastSeen = reviveDate(session.lastSeen);
  const expiresAt = reviveDate(session.expiresAt);
  if (
    !(createdAt && lastSeen && expiresAt) ||
    typeof session.id !== "number" ||
    typeof session.deviceId !== "number"
  ) {
    return null;
  }

  return {
    createdAt,
    deviceId: session.deviceId,
    expiresAt,
    id: session.id,
    lastAuthenticatedAt: reviveDate(session.lastAuthenticatedAt),
    lastSeen,
    user: reviveSessionUser(session.user),
  };
};

export const ADMIN_SESSION_MAX_EXTEND_INTERVAL_MS = 60_000;

export const adminSessionExtendInterval = (idleTimeoutMs: number): number =>
  Math.min(ADMIN_SESSION_MAX_EXTEND_INTERVAL_MS, idleTimeoutMs / 2);

export const isAdminSessionExtensionDue = ({
  expiresAt,
  idleTimeoutMs,
  now = Date.now(),
}: {
  expiresAt: Date;
  idleTimeoutMs: number;
  now?: number;
}): boolean =>
  idleTimeoutMs - (expiresAt.getTime() - now) >
  adminSessionExtendInterval(idleTimeoutMs);

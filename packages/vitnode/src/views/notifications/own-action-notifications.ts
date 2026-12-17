/** How long after a saved change its notification can still arrive. */
const ARRIVAL_WINDOW_MS = 10_000;

/** Notification type → until when its next pop-up is skipped in this tab. */
const skipUntil = new Map<string, number>();

/**
 * Runs a change the site also notifies the member about, such as turning
 * two-factor sign-in off, without popping that notification up in this tab:
 * the screen already confirms the change. It still lands under the bell, in
 * email and on every other device. Starts before the request, because the
 * notification can arrive ahead of its response. Browser-only.
 */
export const withoutOwnNotificationToast = async <T extends { ok: boolean }>(
  notificationType: string,
  change: () => Promise<T>,
): Promise<T> => {
  skipUntil.set(notificationType, Number.POSITIVE_INFINITY);
  let saved = false;
  try {
    const result = await change();
    saved = result.ok;

    return result;
  } finally {
    // Already gone when the notification came before the response.
    if (!saved) skipUntil.delete(notificationType);
    else if (skipUntil.has(notificationType)) {
      skipUntil.set(notificationType, Date.now() + ARRIVAL_WINDOW_MS);
    }
  }
};

/** Whether to skip this pop-up. Answers `true` once per change. */
export const takeOwnNotification = (notificationType: string): boolean => {
  const until = skipUntil.get(notificationType);
  skipUntil.delete(notificationType);

  return until !== undefined && until > Date.now();
};

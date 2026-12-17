/**
 * Web push for notifications, `notifications.push` in the API config.
 * Server-only: read once at startup.
 */
export interface NotificationPushConfig {
  /** Turns web push on. Members can then subscribe in their notification settings. */
  enabled: boolean;
  /**
   * A contact the push services can reach if your server misbehaves: a
   * `mailto:` address or an `https:` URL. Sent in every VAPID token.
   */
  subject: string;
}

/** Push as the running API uses it: on, with a valid subject. */
export interface ResolvedNotificationPushConfig {
  subject: string;
}

/**
 * `null` while push is off.
 *
 * @throws At startup, when push is enabled with a subject that is neither a
 * `mailto:` address nor an `https:` URL.
 */
export const resolveNotificationPushConfig = (
  config: NotificationPushConfig | undefined,
): null | ResolvedNotificationPushConfig => {
  if (!config?.enabled) return null;

  const subject = config.subject.trim();
  const valid =
    /^mailto:[^@\s]+@[^@\s]+$/.test(subject) ||
    (URL.canParse(subject) && new URL(subject).protocol === "https:");
  if (!valid) {
    throw new Error(
      `[VitNode] notifications.push.subject must be a "mailto:" address or an "https:" URL, got "${config.subject}".`,
    );
  }

  return { subject };
};

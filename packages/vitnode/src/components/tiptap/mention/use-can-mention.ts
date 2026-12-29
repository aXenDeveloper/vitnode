import { useCachedSessionUser } from "../use-cached-session-user";

/**
 * Whether the signed-in member's roles may mention, read from the session
 * already in the query cache. `false` without one.
 */
export const useCanMention = (): boolean =>
  useCachedSessionUser(user => user?.canMention === true);

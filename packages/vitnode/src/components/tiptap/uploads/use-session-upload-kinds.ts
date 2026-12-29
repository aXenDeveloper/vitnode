import { useCachedSessionUser } from "../use-cached-session-user";

/**
 * What the signed-in member's roles let them upload into editors, read from
 * the session already in the query cache and joined with `,` so it compares by
 * value. Empty without one.
 */
export const useSessionUploadKinds = (): string =>
  useCachedSessionUser(user => (user?.editorUploadKinds ?? []).join(","));

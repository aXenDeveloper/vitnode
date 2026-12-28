import { isReadOnlyError } from "@vitnode/api/lib/read-only";

export const READ_ONLY_EVENT = "vitnode:read-only";

/**
 * Broadcasts that a read-only site refused the request, so a globally mounted
 * listener can say why. Leaves the body unread. No-op on the server.
 */
export const notifyIfReadOnly = async (response: Response): Promise<void> => {
  if (typeof window === "undefined" || response.status !== 403) return;
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  if (isReadOnlyError(body)) window.dispatchEvent(new Event(READ_ONLY_EVENT));
};

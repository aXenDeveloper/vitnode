import { currentRealtimeRuntime } from "@vitnode/api/ws/runtime";

/** Host command and instance topic: check who may stay in the global chat's room. */
export const RECHECK_GLOBAL = "@vitnode/chats:global.recheck";

/**
 * Checks one member's open global chats now - or everyone's with `null` - on
 * every instance, after something that may have taken their access: a sanction,
 * a role, a setting. Best effort: whatever this misses, the check every open
 * chat gets once a minute finds.
 */
export const recheckGlobalRoom = async (
  userId: null | number,
): Promise<void> => {
  try {
    const runtime = currentRealtimeRuntime();
    runtime.publishToInstances(RECHECK_GLOBAL, { userId });
    await runtime.runOnHost(RECHECK_GLOBAL, { userId });
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.error("Chats could not check the global chat's members:", error);
  }
};

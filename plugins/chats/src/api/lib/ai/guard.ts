import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

const guards = new WeakMap<object, () => Promise<boolean>>();

/**
 * Lets a chats AI action run inside `run`, and nowhere else. Core also has a
 * generic route that runs any action with input from the browser; without a
 * guard the actions refuse, so nobody can have AI read a transcript they made
 * up. `isAllowed` runs right before the provider call and must read access,
 * consent and the source messages again.
 */
export const withAiGuard = async <T>(
  c: Context,
  isAllowed: () => Promise<boolean>,
  run: () => Promise<T>,
): Promise<T> => {
  guards.set(c, isAllowed);
  try {
    return await run();
  } finally {
    guards.delete(c);
  }
};

/** The `authorize` of every chats AI action. */
export const isAiRunAllowed = async (c: object): Promise<boolean> => {
  const isAllowed = guards.get(c);
  if (!isAllowed) return false;
  try {
    return await isAllowed();
  } catch (error) {
    // A refusal: no access, or no consent any more.
    if (error instanceof HTTPException) return false;
    throw error;
  }
};

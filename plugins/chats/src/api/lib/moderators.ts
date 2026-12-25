import type { Context } from "hono";

import { checkStaffPermissionOfUser } from "@vitnode/api/lib/check-staff-permission";

import { manifest } from "@/manifest.gen";

import type { Actor } from "./viewer";

/** Whether the member moderates the global chat. Never grants anything in private conversations. */
export const canModerateGlobal = async (
  c: Context,
  actor: Actor,
  permission: "can_pin" | "can_remove" | "can_silence",
): Promise<boolean> =>
  await checkStaffPermissionOfUser(c, actor, {
    module: "global",
    permission,
    plugin: manifest.id,
    type: "moderator",
  });

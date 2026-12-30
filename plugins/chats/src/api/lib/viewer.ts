import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";

import { roleSettings } from "@/role-settings";

import { refuse } from "./errors";

export type Db = ContentDatabase;

/** The member acting: always from the session, a socket's session or a job's own row - never from input. */
export interface Actor {
  id: number;
  roleId: number;
}

/** The signed-in member allowed to use chats, or a refusal. */
export const requireViewer = async (c: Context): Promise<Actor> => {
  const user = c.get("user");
  if (!user) return refuse("sign_in_required");
  if (!(await getRoleSetting(c, roleSettings.access.use))) {
    return refuse("not_allowed");
  }

  return { id: user.id, roleId: user.roleId };
};

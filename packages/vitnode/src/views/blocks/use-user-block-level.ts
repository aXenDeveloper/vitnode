import type { UserBlockLevel } from "@vitnode/api/lib/user-blocks/const";

import { useQuery } from "@tanstack/react-query";

import { EyeSlashIcon } from "@/icons/eye-slash";
import { ProhibitIcon } from "@/icons/prohibit";
import { useSessionQuery } from "@/tanstack/auth/session-query";

import { userBlockIdsQueryOptions, userBlockLevelOf } from "./blocks-query";

export const USER_BLOCK_LEVEL_ICON = {
  block: ProhibitIcon,
  ignore: EyeSlashIcon,
} as const;

/**
 * How far the signed-in member shuts out `userId`: `block`, `ignore`, or
 * `null` when not at all. Always `null` for guests and a missing author.
 * Known in a signed-in server render (`loadMainShell` loads the lists); in a
 * shared render, only once the browser has them.
 */
export const useUserBlockLevel = (
  userId: null | number | undefined,
): null | UserBlockLevel => {
  const { data: session } = useSessionQuery();
  const { data } = useQuery(
    userBlockIdsQueryOptions({ viewerId: session?.user?.id ?? null }),
  );
  if (userId === null || userId === undefined) return null;

  return userBlockLevelOf(data, userId);
};

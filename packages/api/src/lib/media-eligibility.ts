import type { Context } from "hono";

import { resolveMediaPolicy } from "./media-policy";

/** Only library assets need a separate reuse permission. A newly uploaded editor attachment still uses the editor's own grants. */
export const restrictedMediaIds = async (
  c: Context,
  rows: readonly {
    id: number;
    mediaTrashedAt?: Date | null;
    mediaVersionOf?: number | null;
    metadata?: Record<string, unknown> | null;
    visibility?: string;
  }[],
  contentTypeId: string,
  admin: boolean,
): Promise<Set<number>> => {
  const blocked = new Set<number>();
  let mayReuse: boolean | undefined;
  for (const row of rows) {
    if (row.mediaTrashedAt || row.mediaVersionOf) blocked.add(row.id);
    if (row.metadata?.library !== true) continue;
    mayReuse ??= (await resolveMediaPolicy(c, admin)).reuse;
    if (
      !mayReuse ||
      (row.visibility === "private" &&
        row.metadata.contentTypeId !== contentTypeId)
    )
      blocked.add(row.id);
  }
  return blocked;
};

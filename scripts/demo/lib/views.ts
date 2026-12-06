import type { DemoSql } from "../types";

const DAY = 24 * 60 * 60_000;

/**
 * How often a topic or article "was opened": readers far outnumber posters,
 * so busy threads draw more, older ones had longer to collect views, and a
 * few take off. `weight` scales a whole kind (articles are read more than
 * topics). Draws on the seeded `random`, so a re-run gives the same counts.
 */
export const demoViewCount = ({
  at,
  now,
  random,
  reactions,
  replies,
  weight = 1,
}: {
  at: string;
  now: Date;
  random: () => number;
  reactions: number;
  replies: number;
  weight?: number;
}): number => {
  const ageDays = (now.getTime() - new Date(at).getTime()) / DAY;
  const base = 8 + replies * 14 + reactions * 6 + Math.sqrt(ageDays) * 12;
  // Most land near the base; about one in eight was shared around.
  const spread = 0.5 + random();
  const boost = random() < 0.12 ? 3 + random() * 5 : 1;

  return Math.round(base * weight * spread * boost);
};

/** Sets the view counts of `records`: the API only ever adds one view. */
export const setDemoViews = async (
  sql: DemoSql,
  contentTypeId: string,
  records: readonly { id: number; views?: number }[],
): Promise<void> => {
  for (const { id, views } of records) {
    if (views === undefined)
      throw new Error(`No views drawn for ${String(id)}.`);
    await sql(
      `insert into core_content_views ("contentTypeId", "itemId", count, "updatedAt") values ($1, $2, $3, now()) on conflict ("contentTypeId", "itemId") do update set count = excluded.count, "updatedAt" = excluded."updatedAt"`,
      [contentTypeId, String(id), views],
    );
  }
};

import { type SQL, sql } from "drizzle-orm";

import type { VitNodeApiConfig } from "@/vitnode.config";

import { core_users } from "@/database/users";
import { featureTableName, type ResolvedFeature } from "@/features/define";

import { type ContentTarget, nameOf } from "./content.server";
import { listed } from "./findings";
import { TEMPORARY_MEMBER_EMAIL } from "./temporary-member";

/** `1 topic`, `3 topics`, `2 categories`. */
export const counted = (count: number, noun: string): string => {
  if (count === 1) return `1 ${noun}`;

  return `${String(count)} ${
    /[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`
  }`;
};

/**
 * What the site holds, so that nobody has to look it up in the database after
 * a change: members, content, and the rows of every feature.
 */
export const countSite = async (
  db: VitNodeApiConfig["dbProvider"],
  {
    features,
    types,
  }: { features: readonly ResolvedFeature[]; types: readonly ContentTarget[] },
): Promise<string> => {
  const count = async (table: SQL) => {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(table);

    return rows[0]?.count ?? 0;
  };
  const parts = [
    counted(
      await count(
        sql`${core_users} where ${core_users.email} <> ${TEMPORARY_MEMBER_EMAIL}`,
      ),
      "member",
    ),
    ...(await Promise.all(
      types.map(async target =>
        counted(
          await count(sql`${sql.identifier(target.definition.tableName)}`),
          nameOf(target),
        ),
      ),
    )),
    ...(await Promise.all(
      features.map(async ({ name, tables }) => {
        const rows = await Promise.all(
          [...tables.keys()].map(
            async table =>
              `${String(
                await count(
                  sql`${sql.identifier(featureTableName(name, table))}`,
                ),
              )} ${table}`,
          ),
        );

        return `/${name} (${rows.join(", ")})`;
      }),
    )),
  ];

  return listed(parts);
};

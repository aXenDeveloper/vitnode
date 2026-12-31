import type { PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";

import type { RegisteredContentModel } from "./model";

import { contentDefinitionOf } from "./model";

export const inspectModel = ({ model, pluginId }: RegisteredContentModel) => {
  const definition = contentDefinitionOf(model);
  const tables: PgTable[] = [
    model.table,
    ...Object.values(model.advancedTables.junctions),
    ...Object.values(model.advancedTables.repeatables),
  ];
  if (model.translationTable) tables.push(model.translationTable);
  const links = tables.flatMap(table => {
    const config = getTableConfig(table);
    return config.foreignKeys.flatMap(key => {
      const { columns, foreignColumns, foreignTable } = key.reference();
      const column = columns[0];
      const parent = foreignColumns[0];
      if (!column || !parent || columns.length !== 1) return [];
      return [
        {
          column: column.name,
          source: config.name,
          target: getTableConfig(foreignTable).name,
          targetColumn: parent.name,
        },
      ];
    });
  });
  return {
    contentTypeId: definition.id,
    pluginId,
    table: definition.tableName,
    fields: Object.entries(definition.fields).map(([name, field]) => ({
      name,
      kind: field.kind,
      exposed: definition.publicApi.fields.includes(name),
    })),
    links,
  };
};

/** No user-provided table names. Sample before the anti-join to bound each check. */
export const inspectReferences = async (
  c: Context,
  entry: RegisteredContentModel,
) => {
  const schema = inspectModel(entry);
  type CheckedLink = (typeof schema.links)[number] & {
    missing: number;
    scanned: number;
  };
  const checked: CheckedLink[] = [];
  for (const link of schema.links.slice(0, 24)) {
    const source = sql.identifier(link.source);
    const target = sql.identifier(link.target);
    const column = sql.identifier(link.column);
    const parent = sql.identifier(link.targetColumn);
    const [row] = await c
      .get("db")
      .select({
        missing:
          sql<number>`count(*) filter (where child.ref is not null and parent.${parent} is null)`.mapWith(
            Number,
          ),
        scanned: sql<number>`count(*)`.mapWith(Number),
      })
      .from(
        sql`(select ${column} as ref from ${source} limit 500) child left join ${target} parent on parent.${parent} = child.ref`,
      );
    if (!row) throw new Error("Missing content inspection result.");
    checked.push({ ...link, ...row });
  }
  return { ...schema, checked };
};

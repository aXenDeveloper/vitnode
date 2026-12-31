import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq, inArray } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";

import { core_roles } from "../../database/roles";
import { core_users } from "../../database/users";
import { forEachSqlBatch } from "../../lib/sql-batches";
import { contentIdKey, contentRelationStrategy } from "../ids";
import { isContentReferenceCollection } from "../paths";
import { contentDefinitionOf } from "./model";

const zodReferenceListItemOf = <TValue extends z.ZodType>(value: TValue) =>
  z.object({
    color: z.string().optional(),
    label: z.string(),
    role: z
      .object({
        color: z.string().nullable(),
        prefix: z.string().nullable(),
      })
      .optional(),
    value,
  });

export const zodContentReferenceListItem = zodReferenceListItemOf(z.number());

export const zodContentReferenceListItemAnyId = zodReferenceListItemOf(
  z.union([z.number(), z.string()]),
);

export type ContentReferenceListItem = z.infer<
  typeof zodContentReferenceListItemAnyId
>;

export const contentReferenceListColumns = (
  definition: AnyContentTypeDefinition,
): string[] =>
  definition.admin.list.columns.filter(name => {
    const fieldValue = definition.fields[name];

    return (
      fieldValue !== undefined &&
      isContentReferenceCollection(fieldValue) &&
      (fieldValue.kind === "relation" || fieldValue.kind === "user")
    );
  });

export const contentReferenceListIdsAreNumeric = (
  definition: AnyContentTypeDefinition,
): boolean =>
  contentReferenceListColumns(definition).every(name => {
    const fieldValue = definition.fields[name];

    return (
      fieldValue.kind !== "relation" ||
      contentRelationStrategy(definition, fieldValue) === "serial"
    );
  });

const idsOf = (value: unknown): ContentId[] =>
  Array.isArray(value)
    ? value.filter(
        (id): id is ContentId =>
          typeof id === "number" || typeof id === "string",
      )
    : [];

const userItems = async (
  c: Context,
  ids: number[],
): Promise<Map<string, ContentReferenceListItem>> => {
  const people = new Map<string, ContentReferenceListItem>();
  await forEachSqlBatch(ids, 1, async batch => {
    const rows = await c
      .get("db")
      .select({
        color: core_roles.color,
        label: core_users.name,
        prefix: core_roles.prefix,
        value: core_users.id,
      })
      .from(core_users)
      .leftJoin(core_roles, eq(core_roles.id, core_users.roleId))
      .where(inArray(core_users.id, batch));

    for (const { color, label, prefix, value } of rows) {
      people.set(contentIdKey(value), {
        label,
        role: { color, prefix },
        value,
      });
    }
  });

  return people;
};

const relationItems = async (
  c: Context,
  model: AnyContentModel,
  field: string,
  ids: readonly ContentId[],
): Promise<ContentReferenceListItem[]> => {
  const options = await model
    .service(c)
    .options(field as never, undefined, ids);

  return options.map(({ color, label, value }) => ({
    ...(color === undefined ? {} : { color }),
    label,
    value,
  }));
};

export const withContentReferenceLists = async <TRow extends { id: ContentId }>(
  c: Context,
  model: AnyContentModel,
  rows: readonly TRow[],
): Promise<
  (TRow & { references?: Record<string, ContentReferenceListItem[]> })[]
> => {
  const definition = contentDefinitionOf(model);
  const fields = contentReferenceListColumns(definition);
  if (fields.length === 0 || rows.length === 0) return [...rows];

  const values = await model.advanced.loadMany(
    rows.map(row => row.id),
    c.get("db"),
    fields,
  );

  // User references all share the same projection. Keep relation options
  // separate because each field may have a different target or access policy.
  const userIds = new Set<number>();
  const columns = fields.map(field => {
    const ids = [
      ...new Set(rows.flatMap(row => idsOf(values.get(row.id)?.[field]))),
    ];
    const isUser = definition.fields[field]?.kind === "user";
    if (isUser) {
      for (const id of ids) {
        if (typeof id === "number") userIds.add(id);
      }
    }

    return { field, ids, isUser };
  });
  const people = userItems(c, [...userIds]);
  const itemsByField = await Promise.all(
    columns.map(async ({ field, ids, isUser }) => {
      if (isUser) return [field, await people] as const;
      const items = await relationItems(c, model, field, ids);

      return [
        field,
        new Map(items.map(item => [contentIdKey(item.value), item])),
      ] as const;
    }),
  );

  return rows.map(row => ({
    ...row,
    references: Object.fromEntries(
      itemsByField.map(([field, items]) => [
        field,
        idsOf(values.get(row.id)?.[field]).flatMap(id => {
          if (
            definition.fields[field]?.kind === "user" &&
            typeof id !== "number"
          )
            return [];
          const item = items.get(contentIdKey(id));

          return item ? [item] : [];
        }),
      ]),
    ),
  }));
};

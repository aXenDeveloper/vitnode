import type { Context } from "hono";

import type { AuditWriteInput } from "@/lib/audit/write";
import type { MultiLangValue } from "@/lib/helpers/multi-lang";

import { core_roles } from "@/database/roles";
import { auditDiff } from "@/lib/audit/diff";
import { multiLangAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { parseEmojiIcon, serializeEmojiIcon } from "@/lib/emoji-icon";
import { writeLanguageWords } from "@/lib/save-language-words";
import { manifest } from "@/manifest";

type RoleRow = typeof core_roles.$inferSelect;

/** Every column but the ones that make a role special and the dates. */
export type NewRoleSettings = Partial<
  Omit<
    RoleRow,
    | "createdAt"
    | "default"
    | "guest"
    | "id"
    | "protected"
    | "root"
    | "updatedAt"
  >
>;

/**
 * Writes an ordinary role, its names and its audit entry inside the caller's
 * transaction. For trusted server code: it checks no permission and no input,
 * and emits nothing.
 */
export const insertRole = async (
  c: Context,
  tx: Omit<Context["var"]["db"], "$client">,
  {
    audit,
    name,
    settings: { color, editorUploadKinds, prefix, ...settings },
  }: {
    /** Who the entry names. Omitted, the request decides. */
    audit?: Pick<AuditWriteInput, "actor" | "area" | "metadata">;
    name: NonNullable<MultiLangValue>;
    settings: NewRoleSettings;
  },
): Promise<RoleRow> => {
  const [role] = await tx
    .insert(core_roles)
    .values({
      ...settings,
      color: color?.trim() ? color : null,
      prefix: serializeEmojiIcon(parseEmojiIcon(prefix)) || null,
      ...(editorUploadKinds === undefined
        ? {}
        : { editorUploadKinds: [...new Set(editorUploadKinds)] }),
      updatedAt: new Date(),
    })
    .returning();

  await writeLanguageWords(tx, {
    itemId: role.id,
    pluginCode: "core",
    tableName: "core_roles",
    values: name,
    variable: "name",
  });

  const label = multiLangAuditLabel(name);
  await writeAuditLog(
    c,
    {
      ...audit,
      action: "role.created",
      changes: auditDiff({
        after: { ...role, name: label },
        before: null,
        exclude: ["createdAt", "id", "updatedAt"],
      }),
      pluginId: manifest.id,
      target: { id: role.id, label, type: "role" },
    },
    tx,
  );

  return role;
};

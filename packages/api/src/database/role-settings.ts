import { camelCase, primaryKey } from "drizzle-orm/pg-core";

import { core_roles } from "./roles";

/**
 * The values admins gave plugin role settings (`defineRoleSettings`), one row
 * per role and setting. A setting at its default has no row, so changing a
 * plugin's default reaches every role nobody changed. Goes with the role.
 */
export const core_role_settings = camelCase.table.withRLS(
  "core_role_settings",
  t => ({
    roleId: t
      .integer()
      .notNull()
      .references(() => core_roles.id, { onDelete: "cascade" }),
    pluginId: t.varchar({ length: 255 }).notNull(),
    /** `{group}.{name}`, as the plugin declared it. */
    key: t.varchar({ length: 100 }).notNull(),
    value: t.jsonb().$type<boolean | null | number | string>(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [primaryKey({ columns: [t.roleId, t.pluginId, t.key] })],
);

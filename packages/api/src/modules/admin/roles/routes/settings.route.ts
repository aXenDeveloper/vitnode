import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, eq } from "drizzle-orm";

import type {
  RoleSettingDefinition,
  RoleSettingsConfig,
} from "@/lib/role-settings";

import { buildRoute } from "@/builders";
import { core_role_settings } from "@/database/role-settings";
import { core_roles } from "@/database/roles";
import { roleUpdatedEvent } from "@/events/roles";
import { auditDiff } from "@/lib/audit/diff";
import { roleAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetRoleSettings } from "@/lib/get-role-setting";
import {
  isRoleSettingValue,
  roleSettingAllowsUnlimited,
} from "@/lib/role-settings";

const zodValue = z.union([z.boolean(), z.number(), z.string(), z.null()]);

const zodSetting = z.object({
  /** `{group}.{name}`. */
  key: z.string(),
  name: z.string(),
  type: z.enum(["boolean", "number", "select"]),
  default: zodValue,
  /** The role's value: what it stores, or the default. */
  value: zodValue,
  min: z.number().optional(),
  max: z.number().optional(),
  /** Number settings: whether `null` (unlimited) is allowed. */
  unlimited: z.boolean().optional(),
  options: z.array(z.string()).optional(),
});

const zodRoleSettings = z.object({
  plugins: z.array(
    z.object({
      pluginId: z.string(),
      groups: z.array(
        z.object({ id: z.string(), settings: z.array(zodSetting) }),
      ),
    }),
  ),
});

type RoleSettingsResponse = z.infer<typeof zodRoleSettings>;

const zodError = z.object({ error: z.string(), key: z.string().optional() });

/** `0` reads the defaults a new role starts with. */
const showParams = z.object({
  id: z.coerce.number().int().min(0).openapi({ example: 2 }),
});

const updateParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 2 }),
});

const storageKey = (pluginId: string, key: string) => `${pluginId}:${key}`;

const readRole = async (c: Context, roleId: number) => {
  const [role] = await c
    .get("db")
    .select({ guest: core_roles.guest, id: core_roles.id })
    .from(core_roles)
    .where(eq(core_roles.id, roleId))
    .limit(1);

  return role ?? null;
};

const readStored = async (
  c: Context,
  roleId: number,
): Promise<Map<string, unknown>> => {
  const rows = await c
    .get("db")
    .select({
      key: core_role_settings.key,
      pluginId: core_role_settings.pluginId,
      value: core_role_settings.value,
    })
    .from(core_role_settings)
    .where(eq(core_role_settings.roleId, roleId));

  return new Map(
    rows.map(row => [storageKey(row.pluginId, row.key), row.value]),
  );
};

/** Every plugin's settings for one role, as the editor shows them. */
const describe = (
  configs: readonly RoleSettingsConfig[],
  { guest, stored }: { guest: boolean; stored: ReadonlyMap<string, unknown> },
): RoleSettingsResponse => ({
  plugins: configs.flatMap(({ groups, pluginId }) => {
    const described = Object.entries(groups).flatMap(([group, settings]) => {
      const entries = Object.entries(settings).filter(
        ([, definition]) => !guest || definition.guests !== false,
      );
      if (entries.length === 0) return [];

      return [
        {
          id: group,
          settings: entries.map(([name, definition]) => {
            const key = `${group}.${name}`;
            const saved = stored.get(storageKey(pluginId, key));
            const value = isRoleSettingValue(definition, saved)
              ? saved
              : definition.default;

            return {
              key,
              name,
              type: definition.type,
              default: definition.default,
              value,
              ...(definition.type === "number"
                ? {
                    min: definition.min ?? 0,
                    ...(definition.max === undefined
                      ? {}
                      : { max: definition.max }),
                    unlimited: roleSettingAllowsUnlimited(definition),
                  }
                : {}),
              ...(definition.type === "select"
                ? { options: [...definition.options] }
                : {}),
            };
          }),
        },
      ];
    });

    return described.length > 0 ? [{ pluginId, groups: described }] : [];
  }),
});

export const showRoleSettingsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canView,
  route: {
    method: "get",
    path: "/{id}/settings",
    description:
      "The settings plugins add to a role, with the role's values; `0` reads the defaults of a new role (Admin only)",
    request: { params: showParams },
    responses: {
      200: {
        content: { "application/json": { schema: zodRoleSettings } },
        description: "Every plugin's settings for the role",
      },
      403: { description: "Access Denied" },
      404: {
        content: { "application/json": { schema: zodError } },
        description: "Role not found",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const configs = c.get("core").roleSettings;
    if (id === 0) {
      return c.json(
        describe(configs, { guest: false, stored: new Map() }),
        200,
      );
    }
    const role = await readRole(c, id);
    if (!role) return c.json({ error: "not_found" }, 404);

    return c.json(
      describe(configs, { guest: role.guest, stored: await readStored(c, id) }),
      200,
    );
  },
});

export const updateRoleSettingsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canEdit,
  route: {
    method: "put",
    path: "/{id}/settings",
    description:
      "Save the values of settings plugins add to a role. Settings left out keep their value (Admin only)",
    request: {
      params: updateParams,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              values: z
                .array(
                  z.object({
                    pluginId: z.string(),
                    key: z.string(),
                    value: zodValue,
                  }),
                )
                .max(500),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodRoleSettings } },
        description: "The role's settings after the save",
      },
      400: {
        content: { "application/json": { schema: zodError } },
        description: "An unknown setting, or a value it does not accept",
      },
      403: { description: "Access Denied" },
      404: {
        content: { "application/json": { schema: zodError } },
        description: "Role not found",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { values } = c.req.valid("json");
    const configs = c.get("core").roleSettings;
    const role = await readRole(c, id);
    if (!role) return c.json({ error: "not_found" }, 404);

    const definitions = new Map(
      configs.flatMap(({ groups, pluginId }) =>
        Object.entries(groups).flatMap(([group, settings]) =>
          Object.entries(settings).map(([name, definition]) => [
            storageKey(pluginId, `${group}.${name}`),
            definition,
          ]),
        ),
      ),
    );
    const accepted = new Map<
      string,
      { definition: RoleSettingDefinition; entry: (typeof values)[number] }
    >();
    for (const entry of values) {
      const storage = storageKey(entry.pluginId, entry.key);
      const definition = definitions.get(storage);
      if (
        !definition ||
        accepted.has(storage) ||
        (role.guest && definition.guests === false)
      ) {
        return c.json({ error: "unknown_setting", key: storage }, 400);
      }
      if (!isRoleSettingValue(definition, entry.value)) {
        return c.json({ error: "invalid_value", key: storage }, 400);
      }
      accepted.set(storage, { definition, entry });
    }

    const stored = await readStored(c, id);
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    await c.get("db").transaction(async tx => {
      for (const [storage, { definition, entry }] of accepted) {
        const previous = stored.has(storage)
          ? stored.get(storage)
          : definition.default;
        if (previous !== entry.value) {
          before[storage] = previous;
          after[storage] = entry.value;
        }
        const where = and(
          eq(core_role_settings.roleId, id),
          eq(core_role_settings.pluginId, entry.pluginId),
          eq(core_role_settings.key, entry.key),
        );
        // At its default a setting keeps no row, so a plugin's new default
        // reaches it.
        if (entry.value === definition.default) {
          await tx.delete(core_role_settings).where(where);
          continue;
        }
        await tx
          .insert(core_role_settings)
          .values({
            key: entry.key,
            pluginId: entry.pluginId,
            roleId: id,
            value: entry.value,
          })
          .onConflictDoUpdate({
            set: { updatedAt: new Date(), value: entry.value },
            target: [
              core_role_settings.roleId,
              core_role_settings.pluginId,
              core_role_settings.key,
            ],
          });
      }

      const changes = auditDiff({ after, before });
      if (changes) {
        await writeAuditLog(
          c,
          {
            action: "role.updated",
            changes,
            target: {
              id,
              label: await roleAuditLabel(c, id),
              type: "role",
            },
          },
          tx,
        );
      }
    });

    forgetRoleSettings(c);
    if (Object.keys(after).length > 0) {
      await c.get("events").emit(roleUpdatedEvent, { roleId: id });
    }

    return c.json(
      describe(configs, { guest: role.guest, stored: await readStored(c, id) }),
      200,
    );
  },
});

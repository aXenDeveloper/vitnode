import { z } from "@hono/zod-openapi";

import {
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";

import { roleReferenceSchema as staffRoleSchema } from "../roles/lib/role-reference";

// Shared between the moderators and admins staff lists - both read from a
// permissions table that links either a role or a user to a staff group.
export const staffListAdminQuery = zodPaginationQuery.extend({
  order: z.enum(["asc", "desc"]).optional(),
  orderBy: z.enum(["id", "createdAt", "updatedAt"]).optional(),
});

export { staffRoleSchema };

// A single resolved staff entry - the shape returned by `resolveStaffEdges`.
export const staffEntrySchema = z.object({
  id: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
  unrestricted: z.boolean(),
  protected: z.boolean(),
  self: z.boolean(),
  role: staffRoleSchema.nullable(),
  user: z
    .object({
      id: z.number(),
      name: z.string(),
      nameCode: z.string(),
      avatarColor: z.string(),
      role: staffRoleSchema,
    })
    .nullable(),
});

export const staffListAdminSchema = z.object({
  edges: z.array(staffEntrySchema),
  pageInfo: zodPaginationPageInfo,
});

export const permissionStaffScopeSchema = z.discriminatedUnion("mode", [
  z.object({ family: z.string().max(100), mode: z.literal("all") }),
  z.object({
    family: z.string().max(100),
    mode: z.literal("selected"),
    ids: z.array(z.string().max(64)).max(500),
  }),
]);

export const permissionsStaffArgsSchema = z.object({
  plugin: z.string(),
  module: z.string(),
  permission: z.string(),
  scope: permissionStaffScopeSchema.optional(),
});

export const staffGrantIssueSchema = z.object({
  key: z.string(),
  type: z.enum([
    "dependency_scope",
    "empty_selection",
    "invalid_resource",
    "missing_scope",
    "unexpected_scope",
    "unknown_resource",
    "wrong_family",
  ]),
  dependency: z.string().optional(),
  expected: z.string().optional(),
  ids: z.array(z.string()).optional(),
});

export const staffTypeSchema = z.enum(["admin", "moderator"]);

// Maps a staff entry type to the admin permission-catalog module that gates
// managing it, so moderator and administrator staff can be governed separately.
export const staffPermissionModuleByType = {
  admin: "staff_admins",
  moderator: "staff_moderators",
} as const;

export const staffEntryParams = z.object({
  type: staffTypeSchema,
  id: z.string().openapi({ example: "1" }),
});

export const staffEntryNotFound = {
  content: {
    "application/json": {
      schema: z.object({ error: z.string() }),
    },
  },
  description: "Staff entry not found",
};

export const staffPermissionsSchema = z.object({
  unrestricted: z.boolean(),
  permissions: z.array(permissionsStaffArgsSchema),
});

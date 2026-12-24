import { z } from "@hono/zod-openapi";
import { asc, count, eq, inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  core_profile_field_categories as categories,
  core_profile_fields,
} from "@/database/profile-fields";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  isProfileNameKey,
  PROFILE_FIELD_LIMITS,
  PROFILE_NAME_KEYS,
  profileFieldCategorySchema,
  profileFieldDefinitionSchema,
} from "@/lib/profile-fields/contract";
import { profileFieldsRevision } from "@/lib/profile-fields/policy";
import { profileFieldColumns } from "@/lib/profile-fields/service.server";
import { json } from "@/modules/openapi";

import {
  answerCounts,
  listedStatuses,
  PROFILE_FIELD_LIST_VIEWS,
} from "../lib/definition-input";

export const listProfileFieldsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "Profile field definitions, including account name placements, in display order, with how many members answered each (Admin only). `view=archived` lists archived fields",
    request: {
      query: z.object({
        view: z.enum(PROFILE_FIELD_LIST_VIEWS).default("current"),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce
          .number()
          .int()
          .min(1)
          .max(PROFILE_FIELD_LIMITS.pageSizeMax)
          .default(PROFILE_FIELD_LIMITS.maxFields + PROFILE_NAME_KEYS.length),
      }),
    },
    responses: {
      200: json(
        z.object({
          categories: z.array(profileFieldCategorySchema),
          edges: z.array(
            profileFieldDefinitionSchema.extend({
              /** Members with an answer stored. */
              answers: z.number().int(),
            }),
          ),
          page: z.number().int(),
          pageSize: z.number().int(),
          total: z.number().int(),
          /** Custom fields in every status, against `PROFILE_FIELD_LIMITS.maxFields`. */
          totalAll: z.number().int(),
          /** Fingerprint of every definition, for member forms. */
          revision: z.string(),
        }),
        "Profile fields",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { page, pageSize, view } = c.req.valid("query");
    const db = c.get("db");
    const statuses = [...listedStatuses(view)];
    const [rows, [{ total }], versions, categoryRows] = await Promise.all([
      db
        .select(profileFieldColumns)
        .from(core_profile_fields)
        .innerJoin(
          categories,
          eq(core_profile_fields.categoryId, categories.id),
        )
        .where(inArray(core_profile_fields.status, statuses))
        .orderBy(
          asc(categories.position),
          asc(categories.id),
          asc(core_profile_fields.position),
          asc(core_profile_fields.id),
        )
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db
        .select({ total: count() })
        .from(core_profile_fields)
        .where(inArray(core_profile_fields.status, statuses)),
      db
        .select({
          id: core_profile_fields.id,
          version: core_profile_fields.version,
          key: core_profile_fields.key,
        })
        .from(core_profile_fields),
      db
        .select()
        .from(categories)
        .orderBy(asc(categories.position), asc(categories.id)),
    ]);
    const answers = await answerCounts(
      db,
      rows.map(row => row.id),
    );

    const enabled = c.get("core").personalInformationFields;
    const custom = versions.filter(row => !isProfileNameKey(row.key));

    return c.json(
      {
        categories: categoryRows,
        edges: rows.map(row => ({
          ...row,
          status:
            isProfileNameKey(row.key) && !enabled[row.key]
              ? ("disabled" as const)
              : row.status,
          answers: answers.get(row.id) ?? 0,
        })),
        page,
        pageSize,
        total,
        totalAll: custom.length,
        revision: profileFieldsRevision(custom),
      },
      200,
    );
  },
});

import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  PROMOTION_CRITERIA,
  PROMOTION_CRITERION_GROUPS,
  promotionContentTypes,
} from "@/lib/role-promotions/criteria";
import {
  PROMOTION_INPUT_KINDS,
  PROMOTION_OPERATORS,
} from "@/lib/shared/role-automation";
import { json } from "@/modules/moderation/moderation.schema";

export const promotionCriteriaAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canManagePromotions,
  route: {
    method: "get",
    path: "/criteria",
    description:
      "The condition types the rule editor offers, and the content types a content count can use (Admin only)",
    responses: {
      200: json(
        z.object({
          contentTypes: z.array(
            z.object({
              key: z.string(),
              name: z.string(),
              pluginId: z.string(),
              typeId: z.string(),
            }),
          ),
          criteria: z.array(
            z.object({
              group: z.enum(PROMOTION_CRITERION_GROUPS),
              id: z.string(),
              input: z.enum(PROMOTION_INPUT_KINDS),
              operators: z.array(z.enum(PROMOTION_OPERATORS)),
            }),
          ),
        }),
        "Condition types",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: c =>
    c.json(
      {
        contentTypes: promotionContentTypes(c).map(
          ({ key, name, pluginId, typeId }) => ({
            key,
            name,
            pluginId,
            typeId,
          }),
        ),
        criteria: PROMOTION_CRITERIA.map(({ group, id, input, operators }) => ({
          group,
          id,
          input,
          operators: [...operators],
        })),
      },
      200,
    ),
});

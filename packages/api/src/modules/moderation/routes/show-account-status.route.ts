import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { findSanctions } from "@/lib/moderation/sanctions/load";
import { suspensionOf } from "@/lib/moderation/warnings/suspension";

import {
  ownRestrictionSchema,
  ownSanctionSchema,
  ownWarningSchema,
  serializeOwnRestriction,
  serializeOwnSanction,
  serializeOwnWarnings,
} from "../lib/own-standing";
import { loadActivePoints } from "../lib/warnings";
import { loadUserSanctions, loadUserWarnings } from "../lib/warnings-view";
import { json } from "../moderation.schema";

export const accountStatusRoute = buildRoute({
  route: {
    method: "get",
    path: "/account-status",
    description:
      "The signed-in member's own standing: active warning points, what restricts them now, and the history of their warnings and sanctions. A restriction from a role says so without naming it. Also answers for a suspended account, whose session is otherwise treated as a guest. Never includes staff notes",
    responses: {
      200: json(
        z.object({
          suspension: z.object({ endsAt: z.date().nullable() }).nullable(),
          restrictions: z.array(ownRestrictionSchema),
          activePoints: z.number(),
          warnings: z.array(ownWarningSchema),
          sanctions: z.array(ownSanctionSchema),
        }),
        "The account's standing",
      ),
      401: { description: "Sign in first" },
    },
  },
  handler: async c => {
    const userId = c.get("user")?.id ?? c.get("suspension")?.userId;
    if (!userId) return c.json({ error: "unauthenticated" }, 401);

    const now = new Date();
    const [warnings, sanctions, activePoints, impacts] = await Promise.all([
      loadUserWarnings(c, userId),
      loadUserSanctions(c, userId),
      loadActivePoints(c.get("db"), userId, now),
      findSanctions(c, userId, { now }),
    ]);
    const suspension = suspensionOf(impacts);

    return c.json(
      {
        suspension: suspension ? { endsAt: suspension.endsAt } : null,
        restrictions: impacts.map(serializeOwnRestriction),
        activePoints,
        warnings: await serializeOwnWarnings(c, warnings, now),
        sanctions: sanctions.map(row => serializeOwnSanction(row, now)),
      },
      200,
    );
  },
});

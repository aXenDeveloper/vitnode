import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import {
  silenceMember,
  toRestriction,
  unsilenceMember,
} from "@/api/lib/restrictions";
import { requireViewer } from "@/api/lib/viewer";
import { zodRestriction, zodSilenceInput } from "@/contract/admin";
import { staffPermissions } from "@/staff-permissions";

export const createSilenceRoute = buildRoute({
  moderatorStaffPermission: staffPermissions.moderator.global.canSilence,
  route: {
    method: "post",
    path: "/silences",
    description:
      "Silence a member in the global chat for a while, as a moderator. Replaces the silence they have",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodSilenceInput } },
      },
    },
    responses: { ...REFUSALS, 201: json(zodRestriction, "Silenced") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const row = await silenceMember(
      c,
      { actorId: viewer.id, area: "moderator" },
      c.req.valid("json"),
    );

    return c.json(toRestriction(row), 201, PRIVATE);
  },
});

export const deleteSilenceRoute = buildRoute({
  moderatorStaffPermission: staffPermissions.moderator.global.canSilence,
  route: {
    method: "delete",
    path: "/silences/{userId}",
    description: "End a member's silence early, as a moderator",
    request: {
      params: z.object({ userId: z.coerce.number().int().positive() }),
    },
    responses: { ...REFUSALS, 204: { description: "Ended" } },
  },
  handler: async c => {
    await requireViewer(c);
    await unsilenceMember(c, "moderator", c.req.valid("param").userId);

    return c.body(null, 204);
  },
});

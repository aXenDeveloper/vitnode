import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";
import { BAN_LIMITS, BAN_SCOPES } from "@/lib/moderation/bans";

import { suspendMember } from "../lib/manual-sanctions";
import {
  json,
  warningMessageInputSchema,
  warningStaffNoteInputSchema,
} from "../moderation.schema";
import { body, commonResponses, idParams } from "../warnings.schema";

const createSanctionSchema = z.object({
  type: z.literal("suspension"),
  /** `null` suspends until a moderator lifts it. */
  endsAt: z.iso.datetime().nullable(),
  message: warningMessageInputSchema,
  staffNote: warningStaffNoteInputSchema,
  revokeSessions: z.boolean().default(false),
  ban: z
    .object({
      email: z.boolean().default(false),
      ips: z
        .array(z.string().min(1).max(64))
        .max(BAN_LIMITS.maxIpsPerSanction)
        .default([]),
      scope: z.enum(BAN_SCOPES).default("all"),
    })
    .nullish(),
});

export const createSanctionRoute = buildRoute({
  route: {
    method: "post",
    path: "/members/{id}/suspensions",
    description:
      "Suspend a member directly, with a message they read and a staff-only note. With `ban`, also add their email and chosen IPs (from `GET /members/{id}/ips`) to the ban list in the same transaction. Needs `can_manage_sanctions`",
    request: { params: idParams, ...body(createSanctionSchema) },
    responses: {
      201: json(
        z.object({
          sanctionId: z.number(),
          endsAt: z.date().nullable(),
          banIds: z.array(z.number()),
        }),
        "Member suspended",
      ),
      ...commonResponses,
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const result = await suspendMember(c, moderator, {
      ban: input.ban ?? null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      message: input.message,
      revokeSessions: input.revokeSessions,
      staffNote: input.staffNote,
      userId: id,
    });

    return c.json(result, 201);
  },
});

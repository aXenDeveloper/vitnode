import { z } from "@hono/zod-openapi";
import { and, asc, eq, isNull, like } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  canReviewSubmission,
  reviewableContentTypes,
} from "@/content/approvals/server/queue";
import { core_content_submissions as submissions } from "@/database/content-submissions";
import { core_moderation_sanctions as sanctions } from "@/database/warnings";
import { requireModerator } from "@/lib/moderation/access";
import { WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { json } from "@/modules/openapi";

import { loadMember } from "../lib/sanctions";
import { spamSignals } from "../lib/spam-signals";
import { countSpammerContent } from "../lib/spammer-content";
import { idParams } from "../warnings.schema";

export const spamReviewRoute = buildRoute({
  route: {
    method: "get",
    path: "/members/{id}/spam-review",
    description:
      "Preview the effects of marking a spammer and review submission patterns",
    request: { params: idParams },
    responses: {
      200: json(
        z.object({
          active: z.boolean(),
          published: z.number(),
          pending: z.number(),
          filtered: z.number(),
          burst: z.boolean(),
          duplicate: z.boolean(),
          links: z.boolean(),
        }),
        "Spam review",
      ),
      401: { description: "Sign in first" },
      403: { description: "Not allowed" },
      404: { description: "No such member" },
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    if (
      !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.manageSanctions)
    )
      throw new HTTPException(403);
    const { id } = c.req.valid("param");
    const member = await loadMember(c, id);
    if (await warningTargetRefusal(c, moderator, member))
      throw new HTTPException(403);
    c.header("Cache-Control", "private, no-store");
    const db = c.get("db");
    const [types, rows, published, active] = await Promise.all([
      reviewableContentTypes(c, moderator.set),
      db
        .select({
          pluginId: submissions.pluginId,
          contentTypeId: submissions.contentTypeId,
          containerId: submissions.containerId,
          values: submissions.values,
          createdAt: submissions.createdAt,
          filterReasons: submissions.filterReasons,
        })
        .from(submissions)
        .where(
          and(eq(submissions.authorId, id), eq(submissions.status, "pending")),
        )
        .orderBy(asc(submissions.id))
        .limit(100),
      countSpammerContent(c, id),
      db
        .select({ id: sanctions.id })
        .from(sanctions)
        .where(
          and(
            eq(sanctions.userId, id),
            eq(sanctions.type, "suspension"),
            isNull(sanctions.revokedAt),
            isNull(sanctions.endsAt),
            like(sanctions.idempotencyKey, "spam:%"),
          ),
        )
        .limit(1),
    ]);
    const visible = rows.filter(row => canReviewSubmission(types, row));

    return c.json(
      {
        active: active.length > 0,
        published,
        pending: visible.length,
        filtered: visible.filter(row => row.filterReasons?.length).length,
        ...spamSignals(visible),
      },
      200,
    );
  },
});

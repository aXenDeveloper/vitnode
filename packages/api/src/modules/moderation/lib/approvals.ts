import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { ContentSubmissionRow } from "@/content/approvals/server/submissions";

import { ContentSubmissionDecisionError } from "@/content/approvals/server/decide";
import {
  canReviewSubmission,
  findContentSubmission,
  reviewableContentTypes,
} from "@/content/approvals/server/queue";
import { requireModerator } from "@/lib/moderation/access";
import { spamAdapterOf } from "@/lib/moderation/spam/check";

import { spamReportQueueTask } from "../tasks/spam-report.task";

export const decisionError = (error: unknown): never => {
  if (error instanceof ContentSubmissionDecisionError) {
    throw new HTTPException(error.status, {
      res: Response.json(
        { error: error.code, message: error.message },
        { status: error.status },
      ),
    });
  }

  throw error;
};

/** 404 for a submission the moderator may not review - its existence is not theirs to know. */
export const reviewableSubmission = async (c: Context, id: number) => {
  const moderator = await requireModerator(c);
  const row = await findContentSubmission(c, id);
  if (
    !row ||
    !canReviewSubmission(await reviewableContentTypes(c, moderator.set), row)
  ) {
    throw new HTTPException(404, {
      res: Response.json(
        { error: "notFound", message: "No such submission." },
        { status: 404 },
      ),
    });
  }

  return { moderator, row };
};

/**
 * Feeds a moderator's decision back to a spam service that learns, in a
 * background task. Does nothing without one.
 */
export const reportDecisionToSpamService = async (
  c: Context,
  submission: Pick<ContentSubmissionRow, "id">,
  verdict: "ham" | "spam",
): Promise<void> => {
  if (!spamAdapterOf(c)?.report) return;

  await c.get("queue").dispatch(spamReportQueueTask, {
    submissionId: submission.id,
    userId: null,
    verdict,
  });
};

import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { SpamCheckInput } from "@/models/spam";

import { contentFilterText } from "@/content/server/filters";
import { contentDefinitionOf } from "@/content/server/model";
import { core_content_submissions } from "@/database/content-submissions";
import { core_users } from "@/database/users";

import { findSubmissionModel } from "../../../content/approvals/server/submissions";
import { spamAdapterOf } from "./check";

const loadMember = async (c: Context, userId: number) => {
  const [user] = await c
    .get("db")
    .select({
      email: core_users.email,
      ipAddress: core_users.ipAddress,
      name: core_users.name,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);

  return user ?? null;
};

/**
 * What to report for a submission: the stored spam-check input, or - for one
 * the service never saw - its text with the author's sign-up facts.
 */
const submissionInput = async (
  c: Context,
  submissionId: number,
): Promise<null | SpamCheckInput> => {
  const [submission] = await c
    .get("db")
    .select()
    .from(core_content_submissions)
    .where(eq(core_content_submissions.id, submissionId))
    .limit(1);
  if (!submission) return null;
  if (submission.spamCheck) return submission.spamCheck;

  const model = findSubmissionModel(c, submission);
  const text = model
    ? contentFilterText(contentDefinitionOf(model), submission.values)
    : "";
  const author =
    submission.authorId === null
      ? null
      : await loadMember(c, submission.authorId);

  return {
    email: author?.email,
    ip: author?.ipAddress ?? "",
    kind: "content",
    name: author?.name,
    text,
  };
};

/**
 * Feeds a moderator's decision back to the spam service: a submission's
 * content, or a member's sign-up facts. Does nothing without a service that
 * learns (`report`). Runs from the `spam-report` queue task. Server-only.
 *
 * @throws Whatever the service's `report` throws, so the task retries.
 */
export const reportToSpamService = async (
  c: Context,
  {
    submissionId,
    userId,
    verdict,
  }: {
    submissionId: null | number;
    userId: null | number;
    verdict: "ham" | "spam";
  },
): Promise<void> => {
  const report = spamAdapterOf(c)?.report;
  if (!report) return;

  let input: null | SpamCheckInput = null;
  if (submissionId !== null) {
    input = await submissionInput(c, submissionId);
  } else if (userId !== null) {
    const member = await loadMember(c, userId);
    input = member
      ? {
          email: member.email,
          ip: member.ipAddress ?? "",
          kind: "sign_up",
          name: member.name,
        }
      : null;
  }
  if (!input) return;

  await report({ ...input, verdict });
};

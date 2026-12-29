import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { errorCodeOf } from "@/views/auth/sso/error-code-of";

const DECISION_FAILURES = [
  "decided",
  "forbidden",
  "gone",
  "notFound",
  "stale",
] as const;

export type ApprovalFailure =
  | "rate_limited"
  | "unknown"
  | (typeof DECISION_FAILURES)[number];

export type ApprovalResult =
  | { data: { id: number; status: string }; ok: true }
  | { failure: ApprovalFailure; ok: false };

const failureOf = async (response: Response): Promise<ApprovalFailure> => {
  if (response.status === 429) return "rate_limited";
  const code = await errorCodeOf(response);
  const reported = DECISION_FAILURES.find(failure => failure === code);
  if (reported) return reported;
  if (response.status === 403) return "forbidden";
  if (response.status === 404) return "notFound";

  return "unknown";
};

const settle = async (
  request: () => Promise<Response>,
): Promise<ApprovalResult> => {
  try {
    const response = await request();
    if (response.status !== 200) {
      return { failure: await failureOf(response), ok: false };
    }

    return {
      data: (await response.json()) as { id: number; status: string },
      ok: true,
    };
  } catch {
    return { failure: "unknown", ok: false };
  }
};

const options = { credentials: "include" } as const;

/** `revision` is that of the submission on screen: what was read is approved. */
export const approveSubmission = async ({
  id,
  publishNow,
  revision,
}: {
  id: number;
  publishNow?: boolean;
  revision: string;
}) =>
  await settle(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: {
          body: { revision },
          params: { id },
          query: publishNow ? { publishNow: "true" } : {},
        },
        method: "post",
        module: "moderation",
        options,
        path: "/approvals/{id}/approve",
      }),
  );

export const rejectSubmission = async ({
  id,
  reason,
}: {
  id: number;
  reason: null | string;
}) =>
  await settle(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { reason }, params: { id } },
        method: "post",
        module: "moderation",
        options,
        path: "/approvals/{id}/reject",
      }),
  );

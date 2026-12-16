import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { isIdentityConfirmationCancelled } from "@/lib/fetcher/identity-confirmation";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { saveBlob } from "@/lib/save-blob";
import { fetcher } from "@/tanstack/fetcher";

export class AccountDeletionRequestError extends Error {
  constructor(status: number) {
    super(`The account deletion API answered ${status}.`);
    this.name = "AccountDeletionRequestError";
    this.status = status;
  }

  readonly status: number;
}

export const fetchAccountDeletionStatus = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "users",
    path: "/me/account-deletion",
  });

  if (!response.ok) throw new AccountDeletionRequestError(response.status);

  return await response.json();
};

export type AccountDeletionStatus = Awaited<
  ReturnType<typeof fetchAccountDeletionStatus>
>;

export const accountDeletionQueryKey = (userId: number) =>
  ["account-deletion", "user", userId] as const;

export const accountDeletionQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: fetchAccountDeletionStatus,
    queryKey: accountDeletionQueryKey(userId),
    retry: false,
    /** {@link RECORD_STALE_TIME} - Staff can schedule or cancel from the AdminCP. */
    staleTime: RECORD_STALE_TIME,
  });

export type RequestAccountDeletionResult =
  | {
      /** `cancelled`: they closed the "Confirm it's you" prompt. */
      error:
        | "cancelled"
        | "invalid_password"
        | "not_allowed"
        | "password_required"
        | "reauthentication_required"
        | "server_error"
        | "staff_account";
      ok: false;
    }
  | { ok: true; scheduledAt: Date };

const isKnownError = (
  value: unknown,
): value is Exclude<RequestAccountDeletionResult, { ok: true }>["error"] =>
  value === "invalid_password" ||
  value === "not_allowed" ||
  value === "password_required" ||
  value === "reauthentication_required" ||
  value === "staff_account";

export const requestAccountDeletion = async ({
  password,
}: {
  password?: string;
}): Promise<RequestAccountDeletionResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { password } },
      method: "post",
      module: "users",
      path: "/me/account-deletion",
    });
    if (response.status === 201) {
      const { scheduledAt } = await response.json();

      return { ok: true, scheduledAt: new Date(scheduledAt) };
    }

    if (isIdentityConfirmationCancelled(response)) {
      return { error: "cancelled", ok: false };
    }

    const body: unknown = await response.json().catch(() => null);
    const error =
      typeof body === "object" && body !== null && "error" in body
        ? body.error
        : null;

    return { error: isKnownError(error) ? error : "server_error", ok: false };
  } catch {
    return { error: "server_error", ok: false };
  }
};

export const cancelAccountDeletion = async (): Promise<boolean> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      method: "delete",
      module: "users",
      path: "/me/account-deletion",
    });

    return response.ok || response.status === 404;
  } catch {
    return false;
  }
};

/** `cancelled`: they closed the "Confirm it's you" prompt. */
export type DownloadPersonalDataResult = "cancelled" | "downloaded" | "failed";

/**
 * Fetches the member's data export and hands it to the browser as a download.
 * Browser-only.
 */
export const downloadPersonalData =
  async (): Promise<DownloadPersonalDataResult> => {
    try {
      const response = await fetcherClient({
        plugin: manifest.id,
        method: "get",
        module: "users",
        path: "/me/personal-data",
      });
      if (isIdentityConfirmationCancelled(response)) return "cancelled";
      if (!response.ok) return "failed";

      const blob = new Blob([JSON.stringify(await response.json(), null, 2)], {
        type: "application/json",
      });
      saveBlob(
        blob,
        `personal-data-${new Date().toISOString().slice(0, 10)}.json`,
      );

      return "downloaded";
    } catch {
      return "failed";
    }
  };

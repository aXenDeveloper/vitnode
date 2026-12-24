import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

export interface DeleteAdminUserResult {
  filesKept: number;
  scheduledAt: Date | null | string;
  status: "completed" | "scheduled";
}

/** Erases the account now, or schedules it with the member's grace period. */
export const deleteAdminUser = async (
  id: number,
  { immediately }: { immediately: boolean },
): Promise<AdminMutationResult<DeleteAdminUserResult>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { immediately }, params: { id: String(id) } },
        method: "delete",
        module: "admin/users",
        path: "/{id}",
      }),
  );

export const retryAccountDeletion = async (
  deletionId: number,
): Promise<AdminMutationResult<{ status: "completed" | "failed" }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { deletionId: String(deletionId) } },
        method: "post",
        module: "admin/users",
        path: "/account-deletions/{deletionId}/retry",
      }),
  );

export const cancelAdminAccountDeletion = async (deletionId: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { deletionId: String(deletionId) } },
        method: "delete",
        module: "admin/users",
        path: "/account-deletions/{deletionId}",
      }),
  );

import type { MultiLangValue } from "@vitnode/api/lib/helpers/multi-lang";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

export interface AdminReportReasonInput {
  description: MultiLangValue;
  requiresDetails: boolean;
  title: MultiLangValue;
}

export const createAdminReportReason = async (
  body: AdminReportReasonInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/report-reasons",
        path: "/create",
      }),
    201,
  );

export const updateAdminReportReason = async (
  id: number,
  body: AdminReportReasonInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "patch",
        module: "admin/report-reasons",
        path: "/{id}",
      }),
  );

export const deleteAdminReportReason = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/report-reasons",
        path: "/{id}",
      }),
  );

export const reorderAdminReportReasons = async (ids: number[]) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids } },
        method: "put",
        module: "admin/report-reasons",
        path: "/reorder",
      }),
  );

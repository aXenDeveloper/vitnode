import type { LegalDocumentKind, LegalDraftSave } from "@vitnode/api/lib/legal";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

/** Root of every AdminCP legal query; a save or announcement refreshes them all. */
export const adminLegalQueryRoot = adminQueryRoot("legal");

const options = { credentials: "include" } as const;

/** Both documents: effective, upcoming, draft, history and email status. */
export const adminLegalOverviewQueryOptions = () =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/legal",
        path: "/",
      });
      if (!response.ok)
        throw new AdminRequestError(response.status, "the legal documents");

      return await response.json();
    },
    queryKey: [...adminLegalQueryRoot, "overview"],
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

export type AdminLegalOverview = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof adminLegalOverviewQueryOptions>["queryFn"]>
  >
>;
export type AdminLegalDocument = AdminLegalOverview["documents"][number];
export type AdminLegalVersion = AdminLegalDocument["versions"][number];

/** The editable draft with every translation. */
export const adminLegalDraftQueryOptions = (kind: LegalDocumentKind) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { kind } },
        method: "get",
        module: "admin/legal",
        path: "/{kind}/draft",
      });
      if (!response.ok)
        throw new AdminRequestError(response.status, "the draft");

      return await response.json();
    },
    queryKey: [...adminLegalQueryRoot, kind, "draft"],
    retry: false,
    staleTime: 0,
  });

export type AdminLegalDraft = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof adminLegalDraftQueryOptions>["queryFn"]>
  >
>;

/** One announced version with every translation (immutable). */
export const adminLegalVersionQueryOptions = (
  kind: LegalDocumentKind,
  version: number,
) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { kind, version } },
        method: "get",
        module: "admin/legal",
        path: "/{kind}/versions/{version}",
      });
      if (!response.ok)
        throw new AdminRequestError(response.status, "the version");

      return await response.json();
    },
    queryKey: [...adminLegalQueryRoot, kind, "version", version],
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/** Saves the draft against the revision it was loaded at. */
export const saveAdminLegalDraft = async (
  kind: LegalDocumentKind,
  body: LegalDraftSave,
): Promise<AdminMutationResult<{ revision: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { revision: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { kind } },
        method: "put",
        module: "admin/legal",
        options,
        path: "/{kind}/draft",
      }),
  });

/** Announces exactly `draftRevision`; retrying with the same `requestKey` is safe. */
export const announceAdminLegalDraft = async (
  kind: LegalDocumentKind,
  body: { draftRevision: number; notifyMembers: boolean; requestKey: string },
): Promise<
  AdminMutationResult<{
    effectiveAt: string;
    replayed: boolean;
    version: number;
  }>
> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as {
        effectiveAt: string;
        replayed: boolean;
        version: number;
      },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { kind } },
        method: "post",
        module: "admin/legal",
        options,
        path: "/{kind}/announce",
      }),
  });

/** Renders the announcement email of the saved draft, without sending it. */
export const previewAdminLegalEmail = async (
  kind: LegalDocumentKind,
  languageCode: string,
): Promise<AdminMutationResult<{ html: string; subject: string }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { html: string; subject: string },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { languageCode }, params: { kind } },
        method: "post",
        module: "admin/legal",
        options,
        path: "/{kind}/draft/email-preview",
      }),
  });

/** Queues the failed deliveries of a version again. */
export const retryAdminLegalDeliveries = async (
  kind: LegalDocumentKind,
  version: number,
): Promise<AdminMutationResult<{ retried: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { retried: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: {}, params: { kind, version } },
        method: "post",
        module: "admin/legal",
        options,
        path: "/{kind}/versions/{version}/deliveries/retry",
      }),
  });

import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";
import type {
  BulkMailAudience,
  BulkMailKind,
} from "@vitnode/api/lib/bulk-mail/const";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

/** What the editor page saves. */
export interface AdminBulkMailInput {
  audience: BulkMailAudience;
  body: { languageCode: string; value: RichTextDocument }[];
  kind: BulkMailKind;
  noticeReason: null | string;
  subject: { languageCode: string; value: string }[];
}

const options = { credentials: "include" } as const;
const module = "admin/bulk-mail";

const parseJson = async <T>(response: Response): Promise<T> =>
  (await response.json()) as T;

export const createAdminBulkMail = async (
  body: AdminBulkMailInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: parseJson<{ id: number }>,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module,
        options,
        path: "/",
      }),
  });

export const updateAdminBulkMail = async (
  id: number,
  body: AdminBulkMailInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: parseJson<{ id: number }>,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "patch",
        module,
        options,
        path: "/{id}",
      }),
  });

export const deleteAdminBulkMail = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module,
        options,
        path: "/{id}",
      }),
  });

export const testAdminBulkMail = async (
  id: number,
): Promise<AdminMutationResult<{ email: string }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: parseJson<{ email: string }>,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module,
        options,
        path: "/{id}/test",
      }),
  });

export const sendAdminBulkMail = async (
  id: number,
  scheduledAt?: string,
): Promise<
  AdminMutationResult<{
    status: "scheduled" | "sending";
    totalRecipients: null | number;
  }>
> =>
  await runAdminApiMutation({
    expected: 200,
    parse: parseJson<{
      status: "scheduled" | "sending";
      totalRecipients: null | number;
    }>,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: {
          body: scheduledAt === undefined ? {} : { scheduledAt },
          params: { id },
        },
        method: "post",
        module,
        options,
        path: "/{id}/send",
      }),
  });

const control =
  (path: "/{id}/cancel" | "/{id}/pause" | "/{id}/resume") =>
  async (id: number): Promise<AdminMutationResult<true>> =>
    await runAdminApiMutation({
      expected: 200,
      parse: () => true as const,
      request: async () =>
        await fetcherClient({
          plugin: manifest.id,
          args: { params: { id } },
          method: "post",
          module,
          options,
          path,
        }),
    });

export const pauseAdminBulkMail = control("/{id}/pause");
export const resumeAdminBulkMail = control("/{id}/resume");
export const cancelAdminBulkMail = control("/{id}/cancel");

/** How many members an audience reaches right now. Throws on failure. */
export const countAdminBulkMailAudience = async (body: {
  audience: BulkMailAudience;
  kind: BulkMailKind;
}): Promise<number> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body },
    method: "post",
    module,
    options,
    path: "/audience-count",
  });
  if (!response.ok) {
    throw new Error(`The audience count answered ${response.status}.`);
  }

  return (await response.json()).total;
};

/** The real email for one language, rendered by the API. Throws on failure. */
export const previewAdminBulkMail = async (body: {
  body: AdminBulkMailInput["body"];
  kind: BulkMailKind;
  languageCode: string;
  subject: AdminBulkMailInput["subject"];
}): Promise<{ html: string; subject: string }> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body },
    method: "post",
    module,
    options,
    path: "/preview",
  });
  if (!response.ok) {
    throw new Error(`The preview answered ${response.status}.`);
  }

  return await response.json();
};

/** The `error` code of a refused mutation, from its JSON body. */
export const bulkMailErrorCode = (
  message: string | undefined,
): null | string => {
  if (!message) return null;
  try {
    const body = JSON.parse(message) as unknown;

    return typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
      ? body.error
      : null;
  } catch {
    return null;
  }
};

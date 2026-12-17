import type { UserImageKind } from "@vitnode/api/lib/shared/user-images";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { readApiErrorMessage } from "@/lib/read-api-error";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

/**
 * What changing the primary role does to a running temporary one: `base` waits
 * for it to end, `end_grant` ends it now, `to_secondary` keeps it as a
 * secondary role until its end date.
 */
export type TemporaryPrimaryRole = "base" | "end_grant" | "to_secondary";

export interface AdminUserUpdateInput {
  birthday?: null | string;
  email?: string;
  firstName?: null | string;
  headline?: null | string;
  language?: string;
  lastName?: null | string;
  name?: string;
  nameCode?: string;
  newsletter?: boolean;
  phone?: null | string;
  roleId?: number;
  secondaryRoleIds?: number[];
  showRealName?: boolean;
  timeZone?: null | string;
}

export interface AdminUserUpdated {
  email: string;
  id: number;
  name: string;
  nameCode: string;
}

export const updateAdminUser = async (
  id: number,
  body: AdminUserUpdateInput,
): Promise<AdminMutationResult<AdminUserUpdated>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as AdminUserUpdated,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: String(id) } },
        method: "patch",
        module: "admin/users",
        options: { credentials: "include" },
        path: "/{id}",
      }),
  });

export const updateAdminUserRoles = async (
  id: number,
  body: {
    roleId: number;
    secondaryRoleIds: number[];
    /** Needed while a temporary primary role runs; see the API route. */
    temporaryPrimaryRole?: TemporaryPrimaryRole;
  },
): Promise<AdminMutationResult<AdminUserUpdated>> =>
  await updateAdminUser(id, body);

export interface AdminUserVerified {
  emailVerified: boolean;
  name: string;
}

/** Mark a user's email address verified, from the row action or the detail page. */
export const verifyAdminUserEmail = async (
  id: number,
): Promise<AdminMutationResult<AdminUserVerified>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as AdminUserVerified,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id: String(id) } },
        method: "post",
        module: "admin/users",
        options: { credentials: "include" },
        path: "/{id}/verify-email",
      }),
  });

export interface AdminUserCreateInput {
  email: string;
  name: string;
  password: string;
}

export interface AdminUserCreated {
  email: string;
  id: number;
  name: string;
}

export const createAdminUser = async (
  body: AdminUserCreateInput,
): Promise<AdminMutationResult<AdminUserCreated>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: async response => (await response.json()) as AdminUserCreated,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/users",
        options: { credentials: "include" },
        path: "/create",
      }),
  });

export const adminUserCreateConflictField = (
  message: string,
): "email" | "name" | null => {
  const value = message.trim().toLowerCase();
  if (value.includes("email already exists")) return "email";
  if (value.includes("name already exists")) return "name";

  return null;
};

export class AdminUserImageError extends Error {
  constructor(status: number, message: string) {
    super(message);
    this.name = "AdminUserImageError";
    this.status = status;
  }

  readonly status: number;
}

const imageRejectionOf = async (
  response: Response,
  fallback: string,
): Promise<AdminUserImageError> =>
  new AdminUserImageError(
    response.status,
    (await readApiErrorMessage(response)) ?? fallback,
  );

export const uploadAdminUserImage = async (
  id: number,
  kind: UserImageKind,
  file: File,
): Promise<{ url: string }> => {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetcherClient({
    plugin: manifest.id,
    args: { params: { id: String(id), kind } },
    formData,
    method: "post",
    module: "admin/users",
    options: { credentials: "include" },
    path: "/{id}/images/{kind}",
  });

  if (!response.ok) {
    throw await imageRejectionOf(
      response,
      `The upload answered ${response.status}.`,
    );
  }

  return await response.json();
};

export const removeAdminUserImage = async (
  id: number,
  kind: UserImageKind,
): Promise<void> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { params: { id: String(id), kind } },
    method: "delete",
    module: "admin/users",
    options: { credentials: "include" },
    path: "/{id}/images/{kind}",
  });

  if (!response.ok) {
    throw await imageRejectionOf(
      response,
      `The removal answered ${response.status}.`,
    );
  }
};

import type {
  WebhookDeliveryStatus,
  WebhookError,
} from "@vitnode/api/lib/webhooks/const";

import { manifest } from "@vitnode/api/manifest";

import type { AdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

/** What the create and edit form sends. */
export interface AdminWebhookInput {
  enabled: boolean;
  events: string[];
  includePersonalData: boolean;
  name: string;
  url: string;
}

const options = { credentials: "include" } as const;

/** The `error` code of a refused webhook request (`private_address`, `pending`, ...), if it sent one. */
export const webhookErrorCodeOf = (
  error: AdminMutationError,
): null | string => {
  if (!error.message) return null;
  try {
    const body = JSON.parse(error.message) as unknown;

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

export const createAdminWebhook = async (
  body: AdminWebhookInput,
): Promise<AdminMutationResult<{ id: number; secret: string }>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: async response =>
      (await response.json()) as { id: number; secret: string },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/webhooks",
        options,
        path: "/",
      }),
  });

export const updateAdminWebhook = async (
  id: number,
  body: AdminWebhookInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { id: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "patch",
        module: "admin/webhooks",
        options,
        path: "/{id}",
      }),
  });

export const deleteAdminWebhook = async (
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
        module: "admin/webhooks",
        options,
        path: "/{id}",
      }),
  });

export const rotateAdminWebhookSecret = async (
  id: number,
): Promise<AdminMutationResult<{ id: number; secret: string }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { id: number; secret: string },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module: "admin/webhooks",
        options,
        path: "/{id}/rotate-secret",
      }),
  });

export interface AdminWebhookTestResult {
  deliveryId: string;
  durationMs: number;
  error: null | WebhookError;
  responseStatus: null | number;
  status: WebhookDeliveryStatus;
}

export const testAdminWebhook = async (
  id: number,
): Promise<AdminMutationResult<AdminWebhookTestResult>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as AdminWebhookTestResult,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module: "admin/webhooks",
        options,
        path: "/{id}/test",
      }),
  });

export const redeliverAdminWebhookDelivery = async (
  id: string,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module: "admin/webhooks",
        options,
        path: "/deliveries/{id}/redeliver",
      }),
  });

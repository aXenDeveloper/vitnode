import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type { WebhookFormProps } from "@/views/admin/views/core/webhooks/webhook-form";

import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import {
  createAdminWebhook,
  deleteAdminWebhook,
  updateAdminWebhook,
} from "@/views/admin/views/core/webhooks/webhooks-mutations";
import { adminWebhooksQueryRoot } from "@/views/admin/views/core/webhooks/webhooks-query";

import { useAdminIdentity } from "../identity";

/** Save and delete for the webhook screens, refreshing every cached webhook query after a change. */
export const useAdminWebhookMutations = () => {
  const queryClient = useQueryClient();
  const adminUserId = useAdminIdentity();

  return React.useMemo(() => {
    const refresh = async () => {
      await queryClient.invalidateQueries({
        queryKey: adminWebhooksQueryRoot(adminUserId),
      });
    };

    const onSave: WebhookFormProps["onSave"] = async ({ id, values }) => {
      const result =
        id === undefined
          ? await createAdminWebhook(values)
          : await updateAdminWebhook(id, values);
      if (!isAdminMutationError(result)) await refresh();

      return result;
    };

    const onDelete = async (id: number) => {
      const result = await deleteAdminWebhook(id);
      if (!isAdminMutationError(result)) await refresh();

      return result;
    };

    return { onDelete, onSave, refresh };
  }, [adminUserId, queryClient]);
};

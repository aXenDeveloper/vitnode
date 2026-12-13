import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";

import { contentNouns } from "@vitnode/api/content/admin/labels";
import { WEBHOOK_ALL_EVENTS_SUFFIX } from "@vitnode/api/lib/webhooks/const";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { MAX_NAMESPACES } from "@/tanstack/i18n/query";

import type {
  AdminWebhook,
  AdminWebhookDelivery,
  AdminWebhookEvent,
  AdminWebhookEventGroup,
} from "./webhooks-query";

/** The namespaces every webhooks screen reads. */
export const WEBHOOKS_NAMESPACES = ["admin.webhooks", "core.global"] as const;

/**
 * The plugin messages an event picker line may come from: the plugin's title,
 * its `webhooks` descriptions and its content nouns - only the ones its events
 * use, and never more than one request may load. Core's own live in
 * `admin.webhooks`.
 */
export const webhookPluginNamespaces = (
  groups: readonly AdminWebhookEventGroup[],
): string[] =>
  groups
    .filter(group => group.pluginId !== manifest.id)
    .flatMap(({ events, pluginId }) => [
      `${pluginId}.title`,
      ...(events.some(event => event.contentType)
        ? [`${pluginId}.content`]
        : []),
      ...(events.some(event =>
        event.description.startsWith(`${pluginId}.webhooks.`),
      )
        ? [`${pluginId}.webhooks`]
        : []),
    ])
    .slice(0, MAX_NAMESPACES - WEBHOOKS_NAMESPACES.length);

/** Names plugins and events in the reader's language, falling back to their ids. */
export const useWebhookEventLabels = () => {
  const t = useTranslations("admin.webhooks");
  const tAll = useTranslations() as unknown as ContentLabelTranslator;

  return React.useMemo(() => {
    const plugin = (pluginId: string): string => {
      if (pluginId === manifest.id) return t("events.core");
      const key = `${pluginId}.title`;

      return tAll.has(key) ? tAll(key) : pluginId;
    };

    const event = (pluginId: string, entry: AdminWebhookEvent): string => {
      if (entry.contentType) {
        const key = `admin.webhooks.events.content.${entry.contentType.action}`;
        if (tAll.has(key)) {
          return tAll(key, {
            type: contentNouns({ id: entry.contentType.id }, pluginId, tAll)
              .singular,
          });
        }
      }

      return tAll.has(entry.description) ? tAll(entry.description) : entry.name;
    };

    /** One entry of an endpoint's `events`: an event name, or a whole plugin. */
    const selection = (
      value: string,
      groups: readonly AdminWebhookEventGroup[],
    ): string => {
      if (value.endsWith(WEBHOOK_ALL_EVENTS_SUFFIX)) {
        const pluginId = value.slice(0, -WEBHOOK_ALL_EVENTS_SUFFIX.length);

        return `${plugin(pluginId)}: ${t("form.events_all")}`;
      }
      for (const group of groups) {
        const entry = group.events.find(item => item.name === value);
        if (entry) return event(group.pluginId, entry);
      }

      return value;
    };

    return { event, plugin, selection };
  }, [t, tAll]);
};

/** Active, failing, or off - and why. */
export const WebhookStatusBadge = ({
  webhook,
}: {
  webhook: Pick<
    AdminWebhook,
    "consecutiveFailures" | "disabledReason" | "enabled"
  >;
}) => {
  const t = useTranslations("admin.webhooks.status");

  if (!webhook.enabled) {
    if (webhook.disabledReason === "gone") {
      return <Badge variant="destructive">{t("gone")}</Badge>;
    }
    if (webhook.disabledReason === "failing") {
      return <Badge variant="destructive">{t("failing_off")}</Badge>;
    }

    return <Badge variant="outline">{t("disabled")}</Badge>;
  }
  if (webhook.consecutiveFailures > 0) {
    return <Badge variant="warning">{t("failing")}</Badge>;
  }

  return <Badge variant="success">{t("active")}</Badge>;
};

export const WebhookDeliveryStatusBadge = ({
  status,
}: Pick<AdminWebhookDelivery, "status">) => {
  const t = useTranslations("admin.webhooks.deliveries.status");
  const variant = {
    failed: "destructive",
    pending: "warning",
    success: "success",
  } as const;

  return <Badge variant={variant[status]}>{t(status)}</Badge>;
};

/** The host of a webhook URL - the path often holds a token, so lists never show it. */
export const webhookHost = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

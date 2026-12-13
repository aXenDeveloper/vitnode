import { WEBHOOK_LIMITS } from "@vitnode/api/lib/webhooks/const";
import {
  KeyRoundIcon,
  PencilIcon,
  PowerIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

import type { WebhookFormProps } from "./webhook-form";
import type { WebhookSecretState } from "./webhook-secret-dialog";
import type { AdminWebhook, AdminWebhookEventGroup } from "./webhooks-query";

import { WebhookDeliveries } from "./webhook-deliveries";
import { useWebhookEventLabels, WebhookStatusBadge } from "./webhook-labels";
import { WebhookSecretDialog } from "./webhook-secret-dialog";
import { DeleteWebhookDialog, WebhookFormDialog } from "./webhooks-content";
import {
  rotateAdminWebhookSecret,
  testAdminWebhook,
  updateAdminWebhook,
} from "./webhooks-mutations";

export interface WebhookDetailContentProps {
  canManage: boolean;
  groups: AdminWebhookEventGroup[];
  onChanged: () => Promise<void>;
  /** Deletes the webhook; on success the page is expected to navigate away. */
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onSave: WebhookFormProps["onSave"];
  webhook: AdminWebhook;
}

const Detail = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex flex-col gap-1">
    <dt className="text-muted-foreground text-sm">{label}</dt>
    <dd className="text-sm leading-relaxed">{children}</dd>
  </div>
);

const StateAlerts = ({ webhook }: { webhook: AdminWebhook }) => {
  const t = useTranslations("admin.webhooks.detail");

  if (!webhook.enabled) {
    return (
      <Alert variant={webhook.disabledReason ? "destructive" : "warning"}>
        <AlertTitle>{t("off_title")}</AlertTitle>
        <AlertDescription className="leading-relaxed">
          {webhook.disabledReason === "failing"
            ? t("off_failing")
            : webhook.disabledReason === "gone"
              ? t("off_gone")
              : t("off_manual")}
        </AlertDescription>
      </Alert>
    );
  }
  if (webhook.consecutiveFailures > 0) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("failing_title")}</AlertTitle>
        <AlertDescription className="leading-relaxed">
          {t("failing_desc", {
            count: webhook.consecutiveFailures,
            max: WEBHOOK_LIMITS.failuresToDisable,
          })}
        </AlertDescription>
      </Alert>
    );
  }

  return null;
};

const TestButton = ({
  webhookId,
  onDone,
}: {
  onDone: () => Promise<void>;
  webhookId: number;
}) => {
  const t = useTranslations("admin.webhooks");
  const tErrors = useTranslations("admin.webhooks.errors");
  const [isTesting, setIsTesting] = React.useState(false);

  return (
    <Button
      isLoading={isTesting}
      onClick={async () => {
        setIsTesting(true);
        const result = await testAdminWebhook(webhookId);
        setIsTesting(false);
        if ("error" in result) {
          toast.error(t("test.error"), { description: t("test.error_desc") });

          return;
        }
        const { durationMs, error, responseStatus } = result.data;
        if (error === null) {
          toast.success(t("test.success"), {
            description: t("test.success_desc", {
              duration: durationMs,
              status: String(responseStatus ?? ""),
            }),
          });
        } else {
          toast.error(t("test.failed"), {
            description:
              responseStatus === null
                ? tErrors(error)
                : `HTTP ${String(responseStatus)}`,
          });
        }
        await onDone();
      }}
      variant="outline"
    >
      <SendIcon aria-hidden />
      {t("actions.test")}
    </Button>
  );
};

/** One webhook: its settings and health, the manage actions, and its delivery log. */
export const WebhookDetailContent = ({
  canManage,
  groups,
  onChanged,
  onDelete,
  onSave,
  webhook,
}: WebhookDetailContentProps) => {
  const t = useTranslations("admin.webhooks");
  const labels = useWebhookEventLabels();
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<AdminWebhook | null>(null);
  const [rotateOpen, setRotateOpen] = React.useState(false);
  const [secret, setSecret] = React.useState<null | WebhookSecretState>(null);
  const [isEnabling, setIsEnabling] = React.useState(false);

  const enable = async () => {
    setIsEnabling(true);
    const result = await updateAdminWebhook(webhook.id, {
      enabled: true,
      events: webhook.events,
      includePersonalData: webhook.includePersonalData,
      name: webhook.name,
      url: webhook.url,
    });
    setIsEnabling(false);
    if ("error" in result) {
      toast.error(t("enable.error"), { description: t("enable.error_desc") });

      return;
    }
    await onChanged();
    toast.success(t("enable.success"), {
      description: t("enable.success_desc", { name: webhook.name }),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          {webhook.enabled ? null : (
            <Button
              isLoading={isEnabling}
              onClick={() => {
                void enable();
              }}
            >
              <PowerIcon aria-hidden />
              {t("actions.enable")}
            </Button>
          )}
          <TestButton onDone={onChanged} webhookId={webhook.id} />
          <Button
            onClick={() => {
              setEditOpen(true);
            }}
            variant="outline"
          >
            <PencilIcon aria-hidden />
            {t("actions.edit")}
          </Button>
          <Button
            onClick={() => {
              setRotateOpen(true);
            }}
            variant="outline"
          >
            <KeyRoundIcon aria-hidden />
            {t("actions.rotate")}
          </Button>
          <Button
            onClick={() => {
              setDeleting(webhook);
            }}
            variant="destructive"
          >
            <Trash2Icon aria-hidden />
            {t("actions.delete")}
          </Button>
        </div>
      ) : null}

      <StateAlerts webhook={webhook} />

      <dl className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Detail label={t("columns.status")}>
          <WebhookStatusBadge webhook={webhook} />
        </Detail>
        <Detail label={t("detail.personal")}>
          {webhook.includePersonalData
            ? t("detail.personal_on")
            : t("detail.personal_off")}
        </Detail>
        <Detail label={t("detail.created")}>
          <DateFormat date={webhook.createdAt} />
        </Detail>
        <Detail label={t("detail.last_success")}>
          {webhook.lastSuccessAt ? (
            <DateFormat date={webhook.lastSuccessAt} />
          ) : (
            t("never")
          )}
        </Detail>
        <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-4">
          <dt className="text-muted-foreground text-sm">{t("detail.url")}</dt>
          <dd className="flex items-center gap-2">
            <code className="min-w-0 flex-1 text-sm break-all">
              {webhook.url}
            </code>
            <CopyButton aria-label={t("detail.url")} content={webhook.url} />
          </dd>
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-4">
          <dt className="text-muted-foreground text-sm">
            {t("detail.events")}
          </dt>
          <dd className="flex flex-wrap gap-1.5">
            {webhook.events.map(value => (
              <Badge key={value} variant="secondary">
                {labels.selection(value, groups)}
              </Badge>
            ))}
          </dd>
        </div>
        {webhook.previousSecretExpiresAt ? (
          <p className="text-muted-foreground text-sm leading-relaxed sm:col-span-2 lg:col-span-4">
            {t.rich("detail.previous_secret", {
              date: () => (
                <DateFormat
                  date={webhook.previousSecretExpiresAt ?? ""}
                  showFullDate
                />
              ),
            })}
          </p>
        ) : null}
      </dl>

      <WebhookDeliveries canManage={canManage} webhookId={webhook.id} />

      <WebhookFormDialog
        onOpenChange={setEditOpen}
        onSave={onSave}
        onSaved={() => {
          setEditOpen(false);
        }}
        open={editOpen}
        webhook={webhook}
      />
      <DeleteWebhookDialog
        onClose={() => {
          setDeleting(null);
        }}
        onDelete={onDelete}
        webhook={deleting}
      />
      <ConfirmActionAlertDialog
        description={t("rotate.desc")}
        icon={<KeyRoundIcon />}
        onOpenChange={setRotateOpen}
        onSubmit={async () => {
          const result = await rotateAdminWebhookSecret(webhook.id);
          if ("error" in result) {
            toast.error(t("rotate.error"), {
              description: t("rotate.error_desc"),
            });

            return;
          }
          setRotateOpen(false);
          setSecret({ kind: "rotated", secret: result.data.secret });
          await onChanged();
        }}
        open={rotateOpen}
        textSubmit={t("rotate.confirm")}
        title={t("rotate.title")}
      />
      <WebhookSecretDialog
        onClose={() => {
          setSecret(null);
        }}
        state={secret}
      />
    </div>
  );
};

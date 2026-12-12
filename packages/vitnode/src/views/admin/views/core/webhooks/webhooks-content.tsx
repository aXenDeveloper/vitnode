import { Link } from "@tanstack/react-router";
import { WEBHOOK_LIMITS } from "@vitnode/api/lib/webhooks/const";
import { PencilIcon, PlusIcon, Trash2Icon, WebhookIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";

import type { WebhookFormProps } from "./webhook-form";
import type { WebhookSecretState } from "./webhook-secret-dialog";
import type { AdminWebhook } from "./webhooks-query";

import { webhookHost, WebhookStatusBadge } from "./webhook-labels";
import { WebhookSecretDialog } from "./webhook-secret-dialog";

const WebhookForm = React.lazy(async () => await import("./webhook-form"));

export const webhookHref = (id: number): string =>
  `/admin/core/system/webhooks/${String(id)}`;

const STATIC_NAVIGATION: DataTableNavigation = {
  navigate: () => undefined,
  searchParams: new URLSearchParams(),
};

/** The create or edit Dialog, with its lazily loaded form. */
export const WebhookFormDialog = ({
  onOpenChange,
  onSave,
  onSaved,
  open,
  webhook,
}: Pick<WebhookFormProps, "onSave" | "onSaved" | "webhook"> & {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("admin.webhooks.form");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="flex h-[min(48rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b p-4 pe-14">
          <DialogTitle className="text-balance">
            {webhook ? t("edit_title") : t("create_title")}
          </DialogTitle>
          <DialogDescription className="leading-relaxed text-pretty">
            {t("dialog_desc")}
          </DialogDescription>
        </DialogHeader>
        <React.Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center">
              <Spinner size="xl" />
            </div>
          }
        >
          <WebhookForm
            key={webhook?.id ?? "new"}
            onSave={onSave}
            onSaved={onSaved}
            webhook={webhook}
          />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};

/** Confirms deleting a webhook. */
export const DeleteWebhookDialog = ({
  onClose,
  onDelete,
  webhook: openWebhook,
}: {
  onClose: () => void;
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  webhook: AdminWebhook | null;
}) => {
  const t = useTranslations("admin.webhooks.delete");
  const webhook = useLastPresent(openWebhook);
  const name = webhook?.name ?? "";

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<Trash2Icon />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!webhook) return;
        const result = await onDelete(webhook.id);
        if ("error" in result) {
          toast.error(t("error"), { description: t("unknown") });

          return;
        }
        toast.success(t("success"), {
          description: t("success_desc", { name }),
        });
        onClose();
      }}
      open={openWebhook !== null}
      textSubmit={t("confirm")}
      title={t("title", { name })}
    />
  );
};

export const CreateWebhookButton = ({
  count,
  onCreate,
}: {
  count: number;
  onCreate: () => void;
}) => {
  const t = useTranslations("admin.webhooks");
  const atLimit = count >= WEBHOOK_LIMITS.maxWebhooks;

  return (
    <Button
      disabled={atLimit}
      disabledTooltip={
        atLimit ? t("limit", { max: WEBHOOK_LIMITS.maxWebhooks }) : undefined
      }
      onClick={onCreate}
    >
      <PlusIcon aria-hidden />
      {t("create")}
    </Button>
  );
};

export interface WebhooksContentProps {
  canManage: boolean;
  createOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onSave: WebhookFormProps["onSave"];
  webhooks: AdminWebhook[];
}

/** AdminCP -> System -> Webhooks: the endpoints, their health, and the create/edit/delete flows. */
export const WebhooksContent = ({
  canManage,
  createOpen,
  onCreateOpenChange,
  onDelete,
  onSave,
  webhooks,
}: WebhooksContentProps) => {
  const t = useTranslations("admin.webhooks");
  const [editing, setEditing] = React.useState<AdminWebhook | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<AdminWebhook | null>(null);
  const [secret, setSecret] = React.useState<null | WebhookSecretState>(null);

  return (
    <>
      <DataTableNavigationProvider value={STATIC_NAVIGATION}>
        <ContentDataTable<AdminWebhook>
          columns={[
            {
              accessorKey: "name",
              cell: ({ row }) => (
                <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
                  <Link
                    className="font-medium text-pretty underline-offset-4 hover:underline"
                    to={webhookHref(row.id)}
                  >
                    {row.name}
                  </Link>
                  <span className="text-muted-foreground text-sm break-all">
                    {webhookHost(row.url)}
                  </span>
                </span>
              ),
              className: "min-w-48",
              header: t("columns.name"),
            },
            {
              accessorKey: "events",
              cell: ({ row }) => (
                <span className="text-sm">
                  {t("events_count", { count: row.events.length })}
                </span>
              ),
              className: "w-28",
              header: t("columns.events"),
            },
            {
              accessorKey: "enabled",
              cell: ({ row }) => <WebhookStatusBadge webhook={row} />,
              className: "w-40",
              header: t("columns.status"),
            },
            {
              accessorKey: "lastSuccessAt",
              cell: ({ row }) =>
                row.lastSuccessAt ? (
                  <span className="text-sm">
                    <DateFormat date={row.lastSuccessAt} />
                  </span>
                ) : (
                  <span className="text-muted-foreground text-sm">
                    {t("never")}
                  </span>
                ),
              className: "w-36",
              header: t("columns.last_success"),
            },
            {
              align: "right",
              cell: ({ row }) =>
                canManage ? (
                  <div
                    aria-label={t("actions.label", { name: row.name })}
                    className="flex justify-end gap-1"
                    role="group"
                  >
                    <TooltipWithContent text={t("actions.edit")}>
                      <Button
                        aria-label={`${t("actions.edit")}: ${row.name}`}
                        onClick={() => {
                          setEditing(row);
                          setEditOpen(true);
                        }}
                        size="icon"
                        variant="ghost"
                      >
                        <PencilIcon aria-hidden />
                      </Button>
                    </TooltipWithContent>
                    <TooltipWithContent text={t("actions.delete")}>
                      <Button
                        aria-label={`${t("actions.delete")}: ${row.name}`}
                        onClick={() => {
                          setDeleting(row);
                        }}
                        size="icon"
                        variant="destructive"
                      >
                        <Trash2Icon aria-hidden />
                      </Button>
                    </TooltipWithContent>
                  </div>
                ) : null,
              className: "w-24",
              header: "",
              id: "actions",
            },
          ]}
          customNoResults={{
            description: t("empty.desc"),
            icon: <WebhookIcon />,
            title: t("empty.title"),
          }}
          edges={webhooks}
          id="webhooks-table"
          order={{ defaultOrder: { column: "id", order: "asc" } }}
        />
      </DataTableNavigationProvider>

      <WebhookFormDialog
        onOpenChange={onCreateOpenChange}
        onSave={onSave}
        onSaved={result => {
          onCreateOpenChange(false);
          if (result.secret) {
            setSecret({ kind: "created", secret: result.secret });
          }
        }}
        open={createOpen}
      />
      <WebhookFormDialog
        onOpenChange={setEditOpen}
        onSave={onSave}
        onSaved={() => {
          setEditOpen(false);
        }}
        open={editOpen}
        webhook={editing ?? undefined}
      />
      <DeleteWebhookDialog
        onClose={() => {
          setDeleting(null);
        }}
        onDelete={onDelete}
        webhook={deleting}
      />
      <WebhookSecretDialog
        onClose={() => {
          setSecret(null);
        }}
        state={secret}
      />
    </>
  );
};

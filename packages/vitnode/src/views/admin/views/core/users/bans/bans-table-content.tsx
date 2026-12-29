import { ShieldSlashIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  AdminMutationResult,
} from "@/views/admin/views/core/shared/admin-mutation";

import {
  ConfirmActionAlertDialog,
} from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { useDataTableSelection } from "@/components/table/selection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { UserFormat } from "@/components/user-format";
import { useLastPresent } from "@/hooks/use-last-present";

import type { AdminBan, AdminBansPage } from "./bans-api";

type DeleteBans = (
  ids: number[],
) => Promise<{ deleted: number; failed: number }>;

const BansBulkActions = ({ onDelete }: { onDelete: DeleteBans }) => {
  const t = useTranslations("admin.bans");
  const { clear, selected } = useDataTableSelection();
  const ids = selected.filter((id): id is number => typeof id === "number");

  return (
    <ConfirmActionAlertDialog
      description={t("bulk_delete.desc", { count: ids.length })}
      icon={<TrashIcon />}
      onSubmit={async ({ onClose }) => {
        const result = await onDelete(ids);
        if (result.deleted > 0) {
          toast.success(t("bulk_delete.success", { count: result.deleted }), {
            description: t("bulk_delete.success_desc"),
          });
        }
        if (result.failed > 0) {
          toast.error(t("delete.error"), {
            description: t("bulk_delete.failed", { count: result.failed }),
          });
        }
        clear();
        onClose();
      }}
      submitVariant="destructive"
      textSubmit={
        <>
          <TrashIcon aria-hidden="true" />
          {t("bulk_delete.confirm")}
        </>
      }
      title={t("bulk_delete.title", { count: ids.length })}
    >
      <Button size="sm" variant="destructive">
        <TrashIcon aria-hidden="true" />
        {t("delete.button")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

export const BansTableContent = ({
  canManage,
  data,
  onDelete,
}: {
  canManage: boolean;
  data: AdminBansPage;
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
}) => {
  const t = useTranslations("admin.bans");
  const [openDeleting, setDeleting] = React.useState<AdminBan | null>(null);
  const deleting = useLastPresent(openDeleting);

  const deleteMany: DeleteBans = async ids => {
    const results = await Promise.all(ids.map(onDelete));
    const deleted = results.filter(result => !("error" in result)).length;

    return { deleted, failed: ids.length - deleted };
  };

  return (
    <>
      <ContentDataTable<AdminBan>
        bulkActions={
          canManage ? <BansBulkActions onDelete={deleteMany} /> : undefined
        }
        columns={[
          {
            accessorKey: "value",
            header: t("columns.value"),
            cell: ({ row }) => (
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-foreground font-medium break-all">
                  {row.value}
                </span>
                <span className="text-muted-foreground text-xs">
                  {t(`kinds.${row.kind}`)}
                </span>
              </div>
            ),
          },
          {
            accessorKey: "scope",
            header: t("columns.scope"),
            cell: ({ row }) =>
              row.scope === "all" ? (
                <Badge variant="destructive">{t("scopes.all")}</Badge>
              ) : (
                <Badge variant="secondary">{t("scopes.registration")}</Badge>
              ),
          },
          {
            accessorKey: "reason",
            header: t("columns.reason"),
            cell: ({ row }) =>
              row.reason ? (
                <span className="line-clamp-2 max-w-xs text-sm leading-relaxed">
                  {row.reason}
                </span>
              ) : (
                <span className="text-muted-foreground">-</span>
              ),
          },
          {
            accessorKey: "hits",
            header: t("columns.hits"),
            cell: ({ row }) => (
              <div className="flex flex-col gap-0.5">
                <span className="tabular-nums">{row.hits}</span>
                {row.lastHitAt ? (
                  <span className="text-muted-foreground text-xs">
                    <DateFormat date={row.lastHitAt} />
                  </span>
                ) : null}
              </div>
            ),
          },
          {
            accessorKey: "expiresAt",
            header: t("columns.expires"),
            cell: ({ row }) =>
              row.expiresAt ? (
                <span
                  className={row.active ? undefined : "text-muted-foreground"}
                >
                  {row.active ? null : `${t("expired")} · `}
                  <DateFormat date={row.expiresAt} />
                </span>
              ) : (
                <span className="text-muted-foreground">{t("never")}</span>
              ),
          },
          {
            accessorKey: "createdBy",
            header: t("columns.created_by"),
            cell: ({ row }) => (
              <div className="flex flex-col gap-0.5">
                {row.createdBy ? (
                  <UserFormat format user={row.createdBy} />
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
                <span className="text-muted-foreground text-xs">
                  <DateFormat date={row.createdAt} />
                </span>
              </div>
            ),
          },
          {
            id: "actions",
            header: "",
            align: "right",
            className: "w-16",
            cell: ({ row }) =>
              canManage ? (
                <TooltipWithContent text={t("delete.button")}>
                  <Button
                    aria-label={t("delete.button_for", { value: row.value })}
                    onClick={() => {
                      setDeleting(row);
                    }}
                    size="icon"
                    variant="destructive"
                  >
                    <TrashIcon aria-hidden="true" />
                  </Button>
                </TooltipWithContent>
              ) : null,
          },
        ]}
        customNoResults={{
          description: t("empty_desc"),
          icon: <ShieldSlashIcon />,
          title: t("empty_title"),
        }}
        edges={data.edges}
        id="bans-table"
        order={{
          columns: ["createdAt", "hits", "expiresAt"],
          defaultOrder: { column: "createdAt", order: "desc" },
        }}
        pageInfo={data.pageInfo}
        search
      />

      <ConfirmActionAlertDialog
        description={t("delete.desc")}
        icon={<TrashIcon />}
        onOpenChange={open => {
          if (!open) setDeleting(null);
        }}
        onSubmit={async ({ onClose }) => {
          if (!deleting) return;
          const result = await onDelete(deleting.id);
          if ("error" in result) {
            toast.error(t("delete.error"), {
              description: t("delete.error_desc"),
            });

            return;
          }
          toast.success(t("delete.success"), {
            description: t("delete.success_desc", { value: deleting.value }),
          });
          onClose();
        }}
        open={openDeleting !== null}
        submitVariant="destructive"
        textSubmit={
          <>
            <TrashIcon aria-hidden="true" />
            {t("delete.button")}
          </>
        }
        title={t("delete.title", { value: deleting?.value ?? "" })}
      />
    </>
  );
};

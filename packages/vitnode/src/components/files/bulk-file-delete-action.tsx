import { TrashIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { BulkDeleteFilesResult } from "@/lib/files/bulk-delete";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { useDataTableSelection } from "@/components/table/selection";
import { Button } from "@/components/ui/button";

/** Both file tables supply their own authorized delete callback. */
export const BulkFileDeleteAction = ({
  namespace,
  onDeleteFiles,
}: {
  namespace: "admin.system.files" | "core.files";
  onDeleteFiles: (args: {
    force: boolean;
    ids: number[];
  }) => Promise<BulkDeleteFilesResult>;
}) => {
  const t = useTranslations(namespace);
  const { selected } = useDataTableSelection();
  const [heldByRevisions, setHeldByRevisions] = React.useState<number[]>([]);
  const isForcing = heldByRevisions.length > 0;
  const ids = isForcing ? heldByRevisions : selected;

  const report = (result: BulkDeleteFilesResult) => {
    if (result.deleted > 0) {
      toast.success(t("bulk_delete.success", { count: result.deleted }), {
        description: t("bulk_delete.success_desc", { count: result.deleted }),
      });
    }

    if (result.blockedByContent > 0) {
      toast.error(t("bulk_delete.error", { count: result.blockedByContent }), {
        description: t("bulk_delete.in_use.content", {
          count: result.blockedByContent,
        }),
      });
    }

    if (result.failed > 0) {
      toast.error(t("bulk_delete.error", { count: result.failed }), {
        description: t("bulk_delete.error_desc"),
      });
    }
  };

  return (
    <ConfirmActionAlertDialog
      description={
        isForcing
          ? t("bulk_delete.in_use.revisions.desc", { count: ids.length })
          : t("bulk_delete.desc", { count: ids.length })
      }
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={open => {
        if (!open && isForcing) setHeldByRevisions([]);
      }}
      onSubmit={async ({ onClose }) => {
        const result = await onDeleteFiles({
          force: isForcing,
          ids: ids.filter((id): id is number => typeof id === "number"),
        });
        report(result);

        if (!isForcing && result.heldByRevisions.length > 0) {
          setHeldByRevisions(result.heldByRevisions);

          return;
        }

        onClose();
      }}
      textSubmit={
        isForcing
          ? t("bulk_delete.in_use.revisions.confirm")
          : t("bulk_delete.confirm", { count: ids.length })
      }
      title={t("bulk_delete.title", { count: ids.length })}
    >
      <Button size="sm" variant="destructive">
        <TrashIcon aria-hidden weight="duotone" />
        {t("actions.delete")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

import type {
  DeleteFileResult,
  FileInUse,
} from "@vitnode/api/lib/files/in-use";

import {
  DownloadIcon,
  SpinnerGapIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { saveBlob } from "@/lib/save-blob";

/** Omit a callback when the viewer cannot perform the corresponding action. */
export const FileActionButtons = ({
  download,
  id,
  name,
  namespace,
  onDelete,
}: {
  download?: () => Promise<Pick<Response, "blob" | "ok" | "text">>;
  id: number;
  name: string;
  namespace: "admin.system.files" | "core.files";
  onDelete?: (args: {
    force: boolean;
    id: number;
  }) => Promise<DeleteFileResult>;
}) => {
  const t = useTranslations(namespace);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [heldByRevisions, setHeldByRevisions] =
    React.useState<FileInUse | null>(null);

  const handleDownload = async () => {
    if (!download) return;
    setIsDownloading(true);
    try {
      const res = await download();
      if (!res.ok) throw new Error(await res.text());

      saveBlob(await res.blob(), name, "attached");
    } catch {
      toast.error(t("download.error"), {
        description: t("download.error_desc", { name }),
      });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <>
      {download && (
        <TooltipWithContent text={t("actions.download")}>
          <Button
            aria-busy={isDownloading}
            aria-description={name}
            aria-label={t("actions.download")}
            className="pointer-coarse:size-11"
            disabled={isDownloading}
            focusableWhenDisabled
            onClick={handleDownload}
            size="icon-sm"
            variant="ghost"
          >
            {isDownloading ? (
              <SpinnerGapIcon
                aria-hidden
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <DownloadIcon aria-hidden />
            )}
          </Button>
        </TooltipWithContent>
      )}

      {onDelete && (
        <ConfirmActionAlertDialog
          description={
            heldByRevisions
              ? t("delete.in_use.revisions.desc", {
                  count: heldByRevisions.revisions,
                })
              : t("delete.desc")
          }
          icon={<TrashIcon aria-hidden weight="duotone" />}
          onOpenChange={open => {
            if (!open) setHeldByRevisions(null);
          }}
          onSubmit={async ({ onClose }) => {
            const result = await onDelete({
              force: heldByRevisions !== null,
              id,
            });
            if (result.error) {
              const { inUse } = result.error;

              if (inUse && !inUse.content && inUse.revisions > 0) {
                setHeldByRevisions(inUse);

                return;
              }

              toast.error(t("delete.error"), {
                description: inUse
                  ? t("delete.in_use.content")
                  : t("delete.error_desc", { name }),
              });

              return;
            }

            toast.success(t("delete.success"), {
              description: t("delete.success_desc", { name }),
            });
            onClose();
          }}
          textSubmit={
            heldByRevisions
              ? t("delete.in_use.revisions.confirm")
              : t("delete.confirm")
          }
          title={t("delete.title", { name })}
        >
          <Button
            aria-description={name}
            aria-label={t("actions.delete")}
            className="pointer-coarse:size-11"
            disabled={isDownloading}
            size="icon-sm"
            variant="destructive"
          >
            <TrashIcon aria-hidden weight="duotone" />
          </Button>
        </ConfirmActionAlertDialog>
      )}
    </>
  );
};

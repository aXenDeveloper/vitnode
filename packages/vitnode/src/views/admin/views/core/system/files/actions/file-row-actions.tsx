import { ClosedCaptioningIcon } from "@phosphor-icons/react/ssr";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useTranslations } from "use-intl";

import { FileActionButtons } from "@/components/files/file-action-buttons";
import { FilePreview } from "@/components/files/file-preview";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { fetcherClient } from "@/lib/fetcher-client";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";

import type { DeleteAdminFile } from "../files-delete";
import type { AdminFileRow } from "../files-query";

const FileAltContent = React.lazy(async () =>
  import("../alt/file-alt-content").then(module => ({
    default: module.FileAltContent,
  })),
);

const FILES_EDIT_ALT = coreStaffPermissions.admin.files.canEditAlt;

const fileFacts = (file: AdminFileRow) =>
  [
    file.name,
    file.dimensions
      ? `${file.dimensions.width}×${file.dimensions.height}`
      : null,
    file.mimeType?.replace("image/", "").toUpperCase(),
    file.folder,
  ]
    .filter(Boolean)
    .join(" · ");

const EditAltAction = ({ file }: { file: AdminFileRow }) => {
  const t = useTranslations("admin.system.files.alt");
  const canEdit = useAdminStaffPermission(FILES_EDIT_ALT);
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <TooltipWithContent text={t("open")}>
        <SheetTrigger
          render={
            <Button aria-label={t("open")} size="icon-sm" variant="ghost" />
          }
        >
          <ClosedCaptioningIcon aria-hidden weight="duotone" />
        </SheetTrigger>
      </TooltipWithContent>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-sm">
        <SheetHeader className="flex-row items-center gap-3">
          <FilePreview
            mimeType={file.mimeType}
            name={file.name}
            url={file.url}
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <SheetTitle className="truncate">{t("title")}</SheetTitle>
            <SheetDescription className="truncate text-xs">
              {fileFacts(file)}
            </SheetDescription>
          </div>
        </SheetHeader>
        <React.Suspense
          fallback={
            <FormFieldsPendingSkeleton
              className="p-4"
              footer="sheet"
              rows={2}
            />
          }
        >
          <FileAltContent
            canEdit={canEdit}
            fileId={file.id}
            fileName={file.name}
            onSaved={() => {
              setOpen(false);
            }}
          />
        </React.Suspense>
      </SheetContent>
    </Sheet>
  );
};

export const FileRowActions = ({
  canDelete,
  canDownload,
  file,
  onDelete,
}: {
  canDelete: boolean;
  canDownload: boolean;
  file: AdminFileRow;
  onDelete: DeleteAdminFile;
}) => {
  const { id, mimeType, name } = file;
  const isImage = mimeType?.startsWith("image/") ?? false;

  if (!canDownload && !canDelete && !isImage) {
    return null;
  }

  return (
    <div className="flex items-center justify-end gap-1">
      {isImage ? <EditAltAction file={file} /> : null}

      {(canDownload || canDelete) && (
        <FileActionButtons
          download={
            canDownload
              ? async () =>
                  fetcherClient({
                    plugin: manifest.id,
                    module: "admin/files",
                    path: "/{id}/download",
                    method: "get",
                    args: { params: { id: String(id) }, query: {} },
                    options: { credentials: "include" },
                  })
              : undefined
          }
          id={id}
          name={name}
          namespace="admin.system.files"
          onDelete={canDelete ? onDelete : undefined}
        />
      )}
    </div>
  );
};

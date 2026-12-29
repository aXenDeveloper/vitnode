import { useTranslations } from "use-intl";

import { UserFormat } from "@/components/user-format";
import { FilesTable } from "@/views/files/files-table";

import type { DeleteAdminFile, DeleteAdminFiles } from "./files-delete";
import type { AdminFilesPage } from "./files-query";

import { FileRowActions } from "./actions/file-row-actions";
import { FilesBulkActions } from "./actions/files-bulk-actions";

export const FilesTableContent = ({
  canDelete,
  canDownload,
  data,
  onDeleteFile,
  onDeleteFiles,
}: {
  canDelete: boolean;
  canDownload: boolean;
  data: AdminFilesPage;
  onDeleteFile: DeleteAdminFile;
  onDeleteFiles: DeleteAdminFiles;
}) => {
  const t = useTranslations("admin.system.files");

  return (
    <FilesTable
      actionsClassName="w-28"
      bulkActions={
        canDelete ? (
          <FilesBulkActions onDeleteFiles={onDeleteFiles} />
        ) : undefined
      }
      detailColumn={{
        accessorKey: "user",
        header: t("list.uploadedBy"),
        cell: ({ row }) =>
          row.user ? (
            <UserFormat format user={row.user} />
          ) : (
            <span className="text-muted-foreground">{t("anonymous")}</span>
          ),
      }}
      id="files-table"
      namespace="admin.system.files"
      page={data}
      renderActions={file => (
        <FileRowActions
          canDelete={canDelete}
          canDownload={canDownload}
          file={file}
          onDelete={onDeleteFile}
        />
      )}
    />
  );
};

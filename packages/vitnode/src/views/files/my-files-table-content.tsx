import { useTranslations } from "use-intl";

import type { DeleteMyFile, DeleteMyFiles } from "./my-files-delete";
import type { MyFilesPage } from "./my-files-query";

import { MyFileRowActions } from "./actions/file-row-actions";
import { MyFilesBulkActions } from "./actions/files-bulk-actions";
import { FilesTable } from "./files-table";

export const MyFilesTableContent = ({
  data,
  onDeleteFile,
  onDeleteFiles,
}: {
  data: MyFilesPage;
  onDeleteFile: DeleteMyFile;
  onDeleteFiles: DeleteMyFiles;
}) => {
  const t = useTranslations("core.files");

  return (
    <FilesTable
      actionsClassName="w-10"
      bulkActions={<MyFilesBulkActions onDeleteFiles={onDeleteFiles} />}
      detailColumn={{
        accessorKey: "dimensions",
        header: t("list.dimensions"),
        cell: ({ row }) =>
          row.dimensions ? (
            `${row.dimensions.width} × ${row.dimensions.height}`
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      }}
      id="my-files-table"
      namespace="core.files"
      page={data}
      renderActions={file => (
        <MyFileRowActions
          id={file.id}
          name={file.name}
          onDelete={onDeleteFile}
        />
      )}
    />
  );
};

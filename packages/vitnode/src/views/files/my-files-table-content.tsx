import { useTranslations } from "use-intl";

import { Card, CardContent } from "@/components/ui/card";
import { StorageMeter } from "@/components/ui/storage-meter";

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
    <>
      {data.storage && (
        <Card>
          <CardContent>
            <StorageMeter
              label={t("storage")}
              labels={{
                almostFull: t("storage_meter.almost_full"),
                free: size => (
                  <>{t.rich("storage_meter.free", { size: () => size })}</>
                ),
                full: t("storage_meter.full"),
                of: limit => t("storage_meter.of", { limit }),
                percentUsed: percent => (
                  <>
                    {t.rich("storage_meter.percent_used", {
                      percent: () => percent,
                    })}
                  </>
                ),
                used: t("storage_meter.used"),
              }}
              {...data.storage}
            />
          </CardContent>
        </Card>
      )}
      <FilesTable
        actionsClassName="w-10"
        bulkActions={<MyFilesBulkActions onDeleteFiles={onDeleteFiles} />}
        detailColumn={{
          accessorKey: "dimensions",
          header: t("list.dimensions"),
          cell: ({ row }) =>
            row.dimensions ? (
              `${row.dimensions.width}x${row.dimensions.height}`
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
    </>
  );
};

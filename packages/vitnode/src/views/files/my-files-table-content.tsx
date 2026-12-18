import { FileIcon, FolderIcon } from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { FilePreview } from "@/components/files/file-preview";
import { MetadataCell } from "@/components/files/metadata-cell";
import { ContentDataTable } from "@/components/table/content";

import type { DeleteMyFile, DeleteMyFiles } from "./my-files-delete";
import type { MyFile, MyFilesPage } from "./my-files-query";

import { MyFileRowActions } from "./actions/file-row-actions";
import { MyFilesBulkActions } from "./actions/files-bulk-actions";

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
    <ContentDataTable<MyFile>
      bulkActions={<MyFilesBulkActions onDeleteFiles={onDeleteFiles} />}
      columns={[
        {
          accessorKey: "url",
          header: t("list.preview"),
          className: "w-16",
          cell: ({ row }) => (
            <FilePreview
              mimeType={row.mimeType}
              name={row.name}
              url={row.url}
            />
          ),
        },
        {
          accessorKey: "name",
          header: t("list.name"),
          cell: ({ row }) => (
            <div className="flex max-w-xs flex-col">
              <span className="truncate">{row.name}</span>
              <p className="text-muted-foreground truncate text-sm">
                {row.mimeType ?? row.folder}
              </p>
            </div>
          ),
        },
        {
          accessorKey: "folder",
          header: t("list.folder"),
          cell: ({ row }) => (
            <div className="text-muted-foreground flex items-center gap-2">
              <FolderIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
              <span className="truncate">{row.folder}</span>
            </div>
          ),
        },
        {
          accessorKey: "size",
          header: t("list.size"),
          cell: ({ row }) => formatBytes(row.size),
        },
        {
          accessorKey: "dimensions",
          header: t("list.dimensions"),
          cell: ({ row }) =>
            row.dimensions ? (
              `${row.dimensions.width}x${row.dimensions.height}`
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
        },
        {
          accessorKey: "metadata",
          header: t("list.metadata"),
          cell: ({ row }) => (
            <MetadataCell
              emptyLabel={t("metadata.empty")}
              metadata={row.metadata}
              title={t("metadata.title")}
            />
          ),
        },
        {
          accessorKey: "createdAt",
          header: t("list.createdAt"),
          cell: ({ row }) => <DateFormat date={row.createdAt} />,
        },
        {
          id: "actions",
          header: "",
          align: "right",
          className: "w-10",
          cell: ({ row }) => (
            <MyFileRowActions
              id={row.id}
              name={row.name}
              onDelete={onDeleteFile}
            />
          ),
        },
      ]}
      customNoResults={{
        title: t("noResults.title"),
        description: t("noResults.description"),
        icon: <FileIcon aria-hidden weight="duotone" />,
      }}
      edges={data.edges}
      id="my-files-table"
      order={{
        columns: ["name", "size", "createdAt"],
        defaultOrder: {
          column: "createdAt",
          order: "desc",
        },
      }}
      pageInfo={data.pageInfo}
      search
    />
  );
};

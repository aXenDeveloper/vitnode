import { FileIcon, FolderIcon } from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { DateFormat } from "@/components/date-format";
import { FilePreview } from "@/components/files/file-preview";
import { MetadataCell } from "@/components/files/metadata-cell";
import { ContentDataTable } from "@/components/table/content";

import type { MyFile, MyFilesPage } from "./my-files-query";

/** The uploaded files table of the member's own files and of the AdminCP. */
export const FilesTable = <T extends MyFile>({
  actionsClassName,
  bulkActions,
  detailColumn,
  id,
  namespace,
  page,
  renderActions,
}: {
  actionsClassName: string;
  bulkActions?: React.ReactNode;
  /** The column between the size and the metadata. */
  detailColumn: ColumnDef<T>;
  id: string;
  namespace: "admin.system.files" | "core.files";
  page: { edges: T[]; pageInfo: MyFilesPage["pageInfo"] };
  renderActions: (file: T) => React.ReactElement;
}) => {
  const t = useTranslations(namespace);

  return (
    <ContentDataTable<T>
      bulkActions={bulkActions}
      columns={[
        {
          accessorKey: "url",
          header: t("list.preview"),
          className: "hidden w-16 sm:table-cell",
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
            <div className="flex w-[clamp(7rem,calc(100vw-15rem),12rem)] flex-col sm:w-auto sm:max-w-xs sm:min-w-32">
              <div aria-hidden className="mb-1.5 sm:hidden">
                <FilePreview
                  mimeType={row.mimeType}
                  name={row.name}
                  url={row.url}
                />
              </div>
              <span className="wrap-anywhere whitespace-normal" dir="auto">
                {row.name}
              </span>
              <p className="text-muted-foreground text-sm wrap-anywhere whitespace-normal">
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
              <span
                className="max-w-48 min-w-32 wrap-anywhere whitespace-normal"
                dir="auto"
              >
                {row.folder}
              </span>
            </div>
          ),
        },
        {
          accessorKey: "size",
          header: t("list.size"),
          cell: ({ row }) => formatBytes(row.size),
        },
        detailColumn,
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
          className: actionsClassName,
          cell: ({ row }) => renderActions(row),
        },
      ]}
      customNoResults={{
        title: t("noResults.title"),
        description: t("noResults.description"),
        icon: <FileIcon aria-hidden weight="duotone" />,
      }}
      edges={page.edges}
      id={id}
      order={{
        columns: ["name", "size", "createdAt"],
        defaultOrder: {
          column: "createdAt",
          order: "desc",
        },
      }}
      pageInfo={page.pageInfo}
      search
    />
  );
};

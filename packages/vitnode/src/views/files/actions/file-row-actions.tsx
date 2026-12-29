import { manifest } from "@vitnode/api/manifest";

import { FileActionButtons } from "@/components/files/file-action-buttons";
import { fetcherClient } from "@/lib/fetcher-client";

import type { DeleteMyFile } from "../my-files-delete";

export const MyFileRowActions = ({
  id,
  name,
  onDelete,
}: {
  id: number;
  name: string;
  onDelete: DeleteMyFile;
}) => (
  <div className="flex items-center justify-end gap-1 max-[380px]:flex-col">
    <FileActionButtons
      download={async () =>
        fetcherClient({
          plugin: manifest.id,
          module: "users/files",
          path: "/{id}/download",
          method: "get",
          args: { params: { id: String(id) }, query: {} },
          options: { credentials: "include" },
        })
      }
      id={id}
      name={name}
      namespace="core.files"
      onDelete={onDelete}
    />
  </div>
);

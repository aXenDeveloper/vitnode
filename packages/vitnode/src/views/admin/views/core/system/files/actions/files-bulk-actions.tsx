import { BulkFileDeleteAction } from "@/components/files/bulk-file-delete-action";

import type { DeleteAdminFiles } from "../files-delete";

export const FilesBulkActions = ({
  onDeleteFiles,
}: {
  onDeleteFiles: DeleteAdminFiles;
}) => (
  <BulkFileDeleteAction
    namespace="admin.system.files"
    onDeleteFiles={onDeleteFiles}
  />
);

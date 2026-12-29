import { BulkFileDeleteAction } from "@/components/files/bulk-file-delete-action";

import type { DeleteMyFiles } from "../my-files-delete";

export const MyFilesBulkActions = ({
  onDeleteFiles,
}: {
  onDeleteFiles: DeleteMyFiles;
}) => (
  <BulkFileDeleteAction namespace="core.files" onDeleteFiles={onDeleteFiles} />
);

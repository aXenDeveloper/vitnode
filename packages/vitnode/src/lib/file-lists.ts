import type { QueryClient } from "@tanstack/react-query";

import { adminQueryRoot } from "@/views/admin/table/query";
import { MY_FILES_IDENTITY_ROOT } from "@/views/files/my-files-params";

/** Refresh My files and the AdminCP file list, which both show a new upload. */
export const invalidateFileLists = async (
  queryClient: QueryClient,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: MY_FILES_IDENTITY_ROOT }),
    queryClient.invalidateQueries({ queryKey: adminQueryRoot("files") }),
  ]);
};

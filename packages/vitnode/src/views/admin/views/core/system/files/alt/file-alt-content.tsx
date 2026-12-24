import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { FileAltEditor } from "./file-alt-editor";
import {
  fileAltQueryKey,
  fileAltQueryOptions,
  removeFileAlt,
  saveFileAlt,
  saveFileAltPolicy,
} from "./file-alt-query";

export const FileAltContent = ({
  canEdit,
  fileId,
  fileName,
  onSaved,
}: {
  canEdit: boolean;
  fileId: number;
  fileName: string;
  onSaved: () => void;
}) => {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(fileAltQueryOptions(fileId));

  return (
    <FileAltEditor
      canEdit={canEdit}
      data={data}
      fileName={fileName}
      onPolicyChange={async policy => await saveFileAltPolicy(fileId, policy)}
      onRefresh={async () => {
        await queryClient.invalidateQueries({
          queryKey: fileAltQueryKey(fileId),
        });
      }}
      onRemove={async languageCode => await removeFileAlt(fileId, languageCode)}
      onSave={async body => await saveFileAlt(fileId, body)}
      onSaved={onSaved}
    />
  );
};

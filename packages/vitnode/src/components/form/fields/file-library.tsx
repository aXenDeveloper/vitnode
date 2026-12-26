import type { FileConstraints } from "@vitnode/api/lib/file-constraints";
import type { MediaFile } from "@vitnode/api/lib/media-contract";

import { FolderOpenIcon } from "@phosphor-icons/react/ssr";
import { validateFile } from "@vitnode/api/lib/file-constraints";
import React from "react";
import { useTranslations } from "use-intl";

import { LazyMediaPicker } from "@/components/media-upload/picker-lazy";
import { Button } from "@/components/ui/button";

import type { AutoFormFileValue } from "./file-shared";

/** Selection policy for existing files. The server still validates each id at save. */
export interface AutoFormLibraryOptions {
  /** Use the AdminCP session for administrative fields. */
  admin?: boolean;
  /** Scope private uploads to the content type being edited. */
  contentTypeId?: string;
  /** Keep specialized inputs, such as a transient import, upload-only. */
  enabled?: boolean;
  /** Additional selection restriction for fields with special storage requirements. */
  accepts?: (file: MediaFile) => boolean;
  /** Remember extra data for a custom field before its value changes to the chosen id. */
  onPick?: (file: MediaFile) => void;
}

interface FileLibraryProps extends FileConstraints {
  excludeIds?: readonly number[];
  library?: AutoFormLibraryOptions | false;
  multiple?: boolean;
  remaining: number;
  purpose?: "editor" | "field";
  onPick: (files: AutoFormFileValue[]) => void;
}

export const FileLibrary = ({
  library,
  multiple,
  remaining,
  purpose = { purpose },
  onPick,
  excludeIds,
  ...constraints
}: FileLibraryProps) => {
  const t = useTranslations("core.global.file");
  const [open, setOpen] = React.useState(false);

  if (library === false || library?.enabled === false || remaining <= 0)
    return null;
  const accepts = (file: MediaFile) =>
    !file.trashedAt &&
    !excludeIds?.includes(file.id) &&
    validateFile(constraints, file) === null &&
    (library?.accepts?.(file) ?? true);

  return (
    <>
      <Button
        className="self-start"
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="outline"
      >
        <FolderOpenIcon aria-hidden weight="duotone" />
        {t("library")}
      </Button>
      {open && (
        <React.Suspense fallback={null}>
          <LazyMediaPicker
            {...constraints}
            accepts={accepts}
            admin={library?.admin}
            contentTypeId={library?.contentTypeId}
            excludeIds={excludeIds}
            maxFiles={remaining}
            multiple={multiple}
            onOpenChange={setOpen}
            onSelect={files => {
              const unique = [
                ...new Map(files.map(file => [file.id, file])).values(),
              ];
              if (
                !unique.length ||
                unique.length > remaining ||
                !unique.every(accepts)
              )
                return;
              for (const file of unique) library?.onPick?.(file);
              onPick(
                unique.map(({ id, name, size, mimeType, url, dimensions }) => ({
                  id,
                  name,
                  size,
                  mimeType,
                  url: url ?? "",
                  ...dimensions,
                })),
              );
              setOpen(false);
            }}
            open={open}
            purpose={purpose}
          />
        </React.Suspense>
      )}
    </>
  );
};

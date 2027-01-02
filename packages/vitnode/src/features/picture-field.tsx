import type { ColumnSpec } from "@vitnode/api/features/columns";

import { formatBytes } from "@vitnode/api/lib/format-bytes";
import {
  EDITOR_IMAGE_MAX_BYTES,
  EDITOR_IMAGE_MIME_TYPES,
} from "@vitnode/api/lib/shared/editor-uploads";
import React from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { AutoFormFileValue } from "@/components/form/fields/file";

import { AutoFormFile } from "@/components/form/fields/file";
import { AutoFormFileDisplayContext } from "@/components/form/fields/file-display";
import { FileUploadMessageError } from "@/components/form/fields/file-shared";
import {
  EditorFileTooLargeError,
  EditorStorageFullError,
  EditorUploadRefusedError,
  uploadEditorFile,
} from "@/components/tiptap/uploads/upload";

import { FeatureSiteContext } from "./context";
import { isPictureUrl } from "./picture";
import { shrinkPicture } from "./picture-upload";

/** What may be picked; a phone’s photo is far smaller once it is sent. */
const MAX_PICKED_BYTES = 60 * 1024 * 1024;
/** Stands for the picture a row has: a form knows its address, not its id. */
const CURRENT_ID = Number.MAX_SAFE_INTEGER;

/**
 * Uploads a picture as soon as it is picked and holds its id. Until then the
 * value is the edited row’s own: an address, or the name of an icon.
 */
export const PictureField = ({
  column,
  field,
  ...props
}: ItemAutoFormComponentProps & {
  column: ColumnSpec & { label: string };
}) => {
  const t = useTranslations("core.features.picture");
  const isAdmin = React.use(FeatureSiteContext)?.admin !== undefined;
  const { value } = field as { value: unknown };
  const current =
    typeof value === "string" && isPictureUrl(value) ? value : null;

  const onUpload = async (picked: File): Promise<AutoFormFileValue> => {
    const file = await shrinkPicture(picked);
    if (file.size > EDITOR_IMAGE_MAX_BYTES) {
      throw new FileUploadMessageError(
        t("too_large", { max: formatBytes(EDITOR_IMAGE_MAX_BYTES) }),
      );
    }
    try {
      const { id, url } = await uploadEditorFile(
        isAdmin ? "admin" : "member",
        file,
      );

      return {
        id,
        mimeType: file.type,
        name: picked.name,
        size: file.size,
        url,
      };
    } catch (error) {
      if (error instanceof EditorStorageFullError) {
        throw new FileUploadMessageError(t("storage_full"));
      }
      if (error instanceof EditorFileTooLargeError) {
        throw new FileUploadMessageError(
          t("too_large", { max: formatBytes(error.limit) }),
        );
      }
      if (error instanceof EditorUploadRefusedError && error.message !== "") {
        throw new FileUploadMessageError(error.message);
      }
      throw error;
    }
  };

  return (
    <AutoFormFileDisplayContext value="cover">
      <AutoFormFile
        {...props}
        allowedMimeTypes={EDITOR_IMAGE_MIME_TYPES}
        description={column.hint}
        field={{ ...field, value: current === null ? value : CURRENT_ID }}
        file={
          current === null
            ? null
            : {
                id: CURRENT_ID,
                mimeType: "image/*",
                name: column.label,
                size: 0,
                url: current,
              }
        }
        label={column.label}
        maxBytes={MAX_PICKED_BYTES}
        onUpload={onUpload}
      />
    </AutoFormFileDisplayContext>
  );
};

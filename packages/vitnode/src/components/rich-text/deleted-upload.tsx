import {
  FileLockIcon,
  FileXIcon,
  ImageBrokenIcon,
  VideoCameraSlashIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

/** Whether a rich-text node is an upload whose file was deleted. */
export const isDeletedUploadNode = ({
  attrs,
  type,
}: {
  attrs?: Record<string, unknown>;
  type: string;
}): boolean =>
  (type === "image" || type === "attachment" || type === "video") &&
  attrs?.deleted === true;

/**
 * The placeholder shown instead of an image, video or attachment whose file was
 * deleted from `core_files`: the name or alt text it had, and a note that it
 * is gone. Nothing in it links to the removed file.
 */
export const DeletedUpload = ({
  attrs,
  type,
}: {
  attrs?: Record<string, unknown>;
  type: string;
}) => {
  const t = useTranslations("core.global.editor.uploads");
  const isImage = type === "image";
  const label = isImage ? attrs?.alt : attrs?.name;

  return (
    <span className="tiptap-upload-deleted" data-drag-image="" role="note">
      <span aria-hidden="true" className="tiptap-upload-deleted-icon">
        {isImage ? (
          <ImageBrokenIcon aria-hidden weight="duotone" />
        ) : type === "video" ? (
          <VideoCameraSlashIcon aria-hidden weight="duotone" />
        ) : (
          <FileXIcon aria-hidden weight="duotone" />
        )}
      </span>
      <span className="flex min-w-0 flex-col">
        {typeof label === "string" && label !== "" && (
          <span className="tiptap-attachment-name">{label}</span>
        )}
        <span className="tiptap-attachment-meta">
          {isImage
            ? t("deleted_image")
            : type === "video"
              ? t("deleted_video")
              : t("deleted_file")}
        </span>
      </span>
    </span>
  );
};

/**
 * Whether a rich-text node is an attachment the reader may not download. The
 * server strips its name, size and link before the document leaves the API.
 */
export const isRestrictedUploadNode = ({
  attrs,
  type,
}: {
  attrs?: Record<string, unknown>;
  type: string;
}): boolean => type === "attachment" && attrs?.restricted === true;

/**
 * Shown instead of an attachment the reader may not download: that one is
 * there, and nothing about it - no name, no size, no link.
 */
export const RestrictedUpload = () => {
  const t = useTranslations("core.global.editor.uploads");

  return (
    <span className="tiptap-upload-deleted" data-restricted="" role="note">
      <span aria-hidden="true" className="tiptap-upload-deleted-icon">
        <FileLockIcon aria-hidden weight="duotone" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="tiptap-attachment-name">{t("restricted_title")}</span>
        <span className="tiptap-attachment-meta">{t("restricted_desc")}</span>
      </span>
    </span>
  );
};

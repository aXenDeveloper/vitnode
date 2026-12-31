import { DotsSixVerticalIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import {
  sanitizeRichTextAlign,
  sanitizeRichTextSrc,
} from "@vitnode/api/content/rich-text/elements";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { normalizeEditorImageWidth } from "@vitnode/api/lib/shared/editor-uploads";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import {
  numberAttributeOf,
  stringAttributeOf,
} from "../uploads/attribute-values";
import { DeletedUploadNodeView } from "../uploads/deleted-upload-node-view";
import { editorUploadPreview, finishedEditorUpload } from "../uploads/flow";
import { UploadingOverlay } from "../uploads/uploading-overlay";

const videoAttributesOf = (attrs: Record<string, unknown>) => {
  const height = numberAttributeOf(attrs.naturalHeight);
  const width = numberAttributeOf(attrs.naturalWidth);

  return {
    align: sanitizeRichTextAlign(attrs.textAlign) ?? undefined,
    name: stringAttributeOf(attrs.name) ?? "",
    /** `null` unless both sides are known. */
    naturalSize: height !== null && width !== null ? { height, width } : null,
    size: numberAttributeOf(attrs.size),
    src: sanitizeRichTextSrc(attrs.src),
    uploadId: stringAttributeOf(attrs.uploadId),
    width: normalizeEditorImageWidth(attrs.width),
  };
};

export const EditorVideoNodeView = ({
  deleteNode,
  editor,
  node,
  selected,
}: ReactNodeViewProps) => {
  const t = useTranslations("core.global.editor.video");
  const attributes = videoAttributesOf(node.attrs);
  const { name, naturalSize, size, uploadId, width } = attributes;
  const isUploading =
    uploadId !== null && finishedEditorUpload(uploadId) === null;
  const src = editorUploadPreview(uploadId) ?? attributes.src;

  if (node.attrs.deleted === true) {
    return <DeletedUploadNodeView node={node} selected={selected} />;
  }

  return (
    <NodeViewWrapper
      as="figure"
      className="tiptap-video group/video"
      data-align={attributes.align}
      data-drag-image=""
      data-selected={selected ? "" : undefined}
      style={width === null ? undefined : { width: `${width}%` }}
    >
      <span className="relative block">
        {src === null ? (
          <span className="bg-muted block aspect-video w-full rounded-md" />
        ) : (
          <video
            aria-label={name || undefined}
            className={cn(isUploading && "opacity-60")}
            controls={!isUploading}
            draggable={false}
            height={naturalSize?.height}
            muted={isUploading}
            playsInline
            preload="metadata"
            src={src}
            width={naturalSize?.width}
          />
        )}

        {isUploading && <UploadingOverlay label={t("uploading")} />}
      </span>

      {editor.isEditable && (
        <figcaption
          className="text-muted-foreground flex cursor-grab items-center gap-2 pt-1 text-xs leading-relaxed active:cursor-grabbing"
          contentEditable={false}
          data-drag-handle=""
        >
          <DotsSixVerticalIcon
            aria-hidden="true"
            className="size-3.5 shrink-0"
          />
          <span className="min-w-0 flex-1 truncate">
            {isUploading
              ? t("uploading")
              : [name, size === null ? "" : formatBytes(size)]
                  .filter(Boolean)
                  .join(" · ")}
          </span>
          {!isUploading && (
            <Button
              aria-label={t("remove")}
              className="shrink-0"
              onClick={deleteNode}
              size="icon-sm"
              variant="ghost"
            >
              <TrashIcon aria-hidden="true" weight="duotone" />
            </Button>
          )}
        </figcaption>
      )}
    </NodeViewWrapper>
  );
};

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

import { DeletedUpload } from "@/components/rich-text/deleted-upload";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import { editorUploadPreview, finishedEditorUpload } from "../uploads/flow";

export const EditorVideoNodeView = ({
  deleteNode,
  editor,
  node,
  selected,
}: ReactNodeViewProps) => {
  const t = useTranslations("core.global.editor.video");
  const uploadId =
    typeof node.attrs.uploadId === "string" ? node.attrs.uploadId : null;
  const name = typeof node.attrs.name === "string" ? node.attrs.name : "";
  const size = typeof node.attrs.size === "number" ? node.attrs.size : null;
  const isUploading =
    uploadId !== null && finishedEditorUpload(uploadId) === null;
  const src =
    editorUploadPreview(uploadId) ?? sanitizeRichTextSrc(node.attrs.src);
  const width = normalizeEditorImageWidth(node.attrs.width);
  const naturalWidth =
    typeof node.attrs.naturalWidth === "number"
      ? node.attrs.naturalWidth
      : null;
  const naturalHeight =
    typeof node.attrs.naturalHeight === "number"
      ? node.attrs.naturalHeight
      : null;
  const hasNaturalSize = naturalWidth !== null && naturalHeight !== null;

  if (node.attrs.deleted === true) {
    return (
      <NodeViewWrapper
        data-drag-handle=""
        data-selected={selected ? "" : undefined}
      >
        <DeletedUpload attrs={node.attrs} type={node.type.name} />
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as="figure"
      className="tiptap-video group/video"
      data-align={sanitizeRichTextAlign(node.attrs.textAlign) ?? undefined}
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
            height={hasNaturalSize ? naturalHeight : undefined}
            muted={isUploading}
            playsInline
            preload="metadata"
            src={src}
            width={hasNaturalSize ? naturalWidth : undefined}
          />
        )}

        {isUploading && (
          <span
            className="bg-background/40 absolute inset-0 flex items-center justify-center rounded-md"
            role="status"
          >
            <Spinner />
            <span className="sr-only">{t("uploading")}</span>
          </span>
        )}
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
            weight="duotone"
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

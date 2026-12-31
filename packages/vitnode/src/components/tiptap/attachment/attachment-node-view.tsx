import {
  ArrowSquareOutIcon,
  FileArchiveIcon,
  FileDocIcon,
  FileTextIcon,
  PresentationIcon,
} from "@phosphor-icons/react/ssr";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { sanitizeRichTextHref } from "@vitnode/api/content/rich-text/elements";
import {
  type EditorAttachmentKind,
  editorAttachmentKindOf,
  editorAttachmentMeta,
} from "@vitnode/api/lib/shared/editor-uploads";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import { DeletedUploadNodeView } from "../uploads/deleted-upload-node-view";
import { finishedEditorUpload } from "../uploads/flow";

const KIND_ICONS: Record<EditorAttachmentKind, React.ReactElement> = {
  archive: <FileArchiveIcon aria-hidden weight="duotone" />,
  pdf: <FileTextIcon aria-hidden weight="duotone" />,
  slides: <PresentationIcon aria-hidden weight="duotone" />,
  word: <FileDocIcon aria-hidden weight="duotone" />,
};

export const EditorAttachmentKindIcon = ({
  kind,
}: {
  kind: EditorAttachmentKind;
}) => KIND_ICONS[kind];

export const EditorAttachmentNodeView = ({
  node,
  selected,
}: ReactNodeViewProps) => {
  const t = useTranslations("core.global.editor.attachment");
  const name = typeof node.attrs.name === "string" ? node.attrs.name : "";
  const size = typeof node.attrs.size === "number" ? node.attrs.size : null;
  const src = sanitizeRichTextHref(node.attrs.src);
  const uploadId =
    typeof node.attrs.uploadId === "string" ? node.attrs.uploadId : null;
  const isUploading =
    uploadId !== null && finishedEditorUpload(uploadId) === null;
  const kind = editorAttachmentKindOf(node.attrs.mimeType) ?? "pdf";

  if (node.attrs.deleted === true) {
    return <DeletedUploadNodeView node={node} selected={selected} />;
  }

  return (
    <NodeViewWrapper
      className="tiptap-attachment group/attachment"
      data-drag-handle=""
      data-drag-image=""
      data-kind={kind}
      data-selected={selected ? "" : undefined}
    >
      <span
        aria-hidden="true"
        className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md [&_svg]:size-5"
      >
        {isUploading ? <Spinner /> : <EditorAttachmentKindIcon kind={kind} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="tiptap-attachment-name">{name}</span>
        <span className="tiptap-attachment-meta">
          {isUploading ? t("uploading") : editorAttachmentMeta({ name, size })}
        </span>
      </span>
      {src !== null && !isUploading && (
        <Button
          aria-label={t("open", { name })}
          className="shrink-0"
          nativeButton={false}
          render={
            // `Button` puts its children inside the link and `aria-label` names it.
            // react-doctor-disable-next-line react-doctor/anchor-has-content
            <a href={src} rel="noopener noreferrer nofollow" target="_blank" />
          }
          size="icon-sm"
          variant="ghost"
        >
          <ArrowSquareOutIcon aria-hidden />
        </Button>
      )}
    </NodeViewWrapper>
  );
};

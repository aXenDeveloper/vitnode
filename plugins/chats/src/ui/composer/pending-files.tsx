import { ArrowClockwiseIcon, XIcon } from "@phosphor-icons/react/ssr";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentFileIcon,
  AttachmentMedia,
  AttachmentTitle,
} from "@vitnode/core/components/ui/attachment";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useFormatter, useTranslations } from "use-intl";

import { useChatsErrorText } from "@/client/error-text";

import { useFileSize } from "../message/use-file-size";
import { type PendingFile, removeFile, retryFile } from "./uploads";

const FileCard = ({
  conversationId,
  item,
}: {
  conversationId: number;
  item: PendingFile;
}) => {
  const t = useTranslations("@vitnode/chats.composer.files");
  const format = useFormatter();
  const formatSize = useFileSize();
  const errorText = useChatsErrorText();
  const { error, file, key, previewUrl, progress, status } = item;
  const percent = format.number(progress, { style: "percent" });
  const removeLabel = t(status === "uploading" ? "cancel" : "remove", {
    name: file.name,
  });

  return (
    <Attachment
      className="w-56"
      size="sm"
      state={status === "uploading" && progress >= 1 ? "processing" : status}
    >
      <AttachmentMedia variant={previewUrl ? "image" : undefined}>
        {previewUrl ? (
          <img alt="" src={previewUrl} />
        ) : (
          <AttachmentFileIcon name={file.name} />
        )}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{file.name}</AttachmentTitle>
        <AttachmentDescription
          className={status === "error" ? "whitespace-normal" : "tabular-nums"}
          role={status === "error" ? "alert" : undefined}
        >
          {status === "error"
            ? error
              ? errorText(error)
              : t("failed")
            : status === "uploading"
              ? percent
              : formatSize(file.size)}
        </AttachmentDescription>
      </AttachmentContent>
      <AttachmentActions className="pe-1">
        {status === "error" && (
          <TooltipWithContent text={t("retry", { name: file.name })}>
            <AttachmentAction
              aria-label={t("retry", { name: file.name })}
              onClick={() => {
                retryFile(conversationId, key);
              }}
            >
              <ArrowClockwiseIcon aria-hidden />
            </AttachmentAction>
          </TooltipWithContent>
        )}
        <TooltipWithContent text={removeLabel}>
          <AttachmentAction
            aria-label={removeLabel}
            onClick={() => {
              removeFile(conversationId, key);
            }}
          >
            <XIcon aria-hidden />
          </AttachmentAction>
        </TooltipWithContent>
      </AttachmentActions>
      {status === "uploading" && (
        <div
          aria-label={t("uploading", { name: file.name, percent })}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(progress * 100)}
          className="bg-muted absolute inset-x-2 bottom-1 h-0.5 overflow-hidden rounded-full"
          role="progressbar"
        >
          <div
            className="bg-primary size-full origin-left rtl:origin-right"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      )}
    </Attachment>
  );
};

/** The files that go with the next message, each with its own progress. */
export const PendingFiles = ({
  conversationId,
  files,
}: {
  conversationId: number;
  files: readonly PendingFile[];
}) => {
  const t = useTranslations("@vitnode/chats.composer.files");
  if (files.length === 0) return null;

  return (
    <ul
      aria-label={t("label")}
      className="flex max-h-36 flex-wrap gap-2 overflow-y-auto overscroll-contain px-3 pt-3"
    >
      {files.map(item => (
        <li key={item.key}>
          <FileCard conversationId={conversationId} item={item} />
        </li>
      ))}
    </ul>
  );
};

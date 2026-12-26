import { ArrowCounterClockwiseIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useMutation } from "@tanstack/react-query";
import {
  fileAcceptAttribute,
  fileFormatLabels,
  validateFile,
} from "@vitnode/api/lib/file-constraints";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { AlertReveal } from "@/components/ui/alert-reveal";
import { AttachmentAction } from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";
import { FormControl, useFormPendingUpload } from "@/components/ui/form";

import type { ItemAutoFormComponentProps } from "../auto-form";
import type { AutoFormFileValue } from "./file-shared";
import type { FileUploadOptions } from "./file-upload-queue";

import { AutoFormFieldFrame } from "../common/field-frame";
import { AutoFormFileDisplayContext } from "./file-display";
import { FileLibrary, type AutoFormLibraryOptions } from "./file-library";
import {
  FileCard,
  FileDropzone,
  FileError,
  FilePickerPrompt,
  isImageFile,
  resolveFormFiles,
  useUploadFailureMessage,
} from "./file-shared";

export type { AutoFormLibraryOptions } from "./file-library";
export type { AutoFormFileDisplay } from "./file-display";
export { AutoFormFileDisplayContext } from "./file-display";
export type { AutoFormFileValue } from "./file-shared";
export type { FileUploadOptions } from "./file-upload-queue";

export interface AutoFormFileProps extends ItemAutoFormComponentProps {
  /** Files with other extensions are rejected before upload. */
  allowedExtensions?: readonly string[];
  /** Files with other MIME types are rejected before upload. */
  allowedMimeTypes?: readonly string[];
  /** The stored file the field's initial id points at, so it can be shown. */
  file?: AutoFormFileValue | null;
  label?: React.ReactNode;
  /** Choose compatible existing files without uploading another copy. Pass false to opt out. */
  library?: AutoFormLibraryOptions | false;
  /** The largest accepted file, in bytes. */
  maxBytes: number;
  /**
   * Uploads a picked file and resolves with the stored file; its `id` becomes
   * the field value. Report progress and honour `signal` to support cancel.
   */
  onUpload: (
    file: File,
    options: FileUploadOptions,
  ) => Promise<AutoFormFileValue>;
}

const fileFieldState = ({
  hasError,
  hasFile,
  isPending,
}: {
  hasError: boolean;
  hasFile: boolean;
  isPending: boolean;
}) => {
  if (isPending) return "uploading";
  if (hasError) return "error";

  return hasFile ? "done" : "idle";
};

const useFileUpload = ({
  constraints,
  onStored,
  onUpload,
}: {
  constraints: Parameters<typeof validateFile>[0] & { maxBytes: number };
  onStored: (stored: AutoFormFileValue) => void;
  onUpload: AutoFormFileProps["onUpload"];
}) => {
  const t = useTranslations("core.global.file");
  const failureMessage = useUploadFailureMessage();
  const [rejected, setRejected] = React.useState<null | string>(null);
  const [progress, setProgress] = React.useState<null | number>(null);
  const controllerRef = React.useRef<AbortController | null>(null);
  const formats = fileFormatLabels(constraints);

  const upload = useMutation({
    mutationFn: async (chosen: File) => {
      const controller = new AbortController();
      controllerRef.current = controller;
      setProgress(null);

      const stored = await onUpload(chosen, {
        onProgress: fraction => {
          if (!controller.signal.aborted && Number.isFinite(fraction)) {
            setProgress(Math.min(1, Math.max(0, fraction)));
          }
        },
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();

      return stored;
    },
    retry: false,
    onSuccess: stored => {
      setRejected(null);
      onStored(stored);
    },
  });

  const errorMessage =
    rejected ??
    (upload.isError
      ? (failureMessage({
          attempted: upload.variables,
          error: upload.error,
          formats,
          maxBytes: constraints.maxBytes,
        }) ?? t("errors.upload_failed"))
      : null);

  const pick = (chosen: File | undefined) => {
    if (!chosen) return;

    const rejection = validateFile(constraints, {
      mimeType: chosen.type,
      name: chosen.name,
      size: chosen.size,
    });
    if (rejection) {
      upload.reset();
      setRejected(
        rejection.reason === "size"
          ? t("errors.too_large", {
              max: formatBytes(constraints.maxBytes),
              size: rejection.value,
            })
          : t("errors.wrong_format", {
              formats: formats.join(", "),
              value: rejection.value,
            }),
      );

      return;
    }

    setRejected(null);
    upload.mutate(chosen);
  };

  const cancel = () => {
    controllerRef.current?.abort();
    upload.reset();
    setProgress(null);
  };

  const retry = () => {
    if (upload.variables) upload.mutate(upload.variables);
  };

  const reset = () => {
    upload.reset();
    setRejected(null);
  };

  return {
    cancel,
    errorMessage,
    pick,
    progress,
    rejected,
    reset,
    retry,
    upload,
  };
};

/**
 * A single-file upload for an `AutoForm` field that stores a file id (or
 * `null` after removal). The file is uploaded as soon as it is picked, through
 * `onUpload`; the form only ever holds the id.
 */
export const AutoFormFile = ({
  allowedExtensions,
  allowedMimeTypes,
  description,
  field,
  file: initialFile,
  label,
  labelRight,
  library,
  maxBytes,
  onUpload,
  otherProps: { isOptional },
  tip,
}: AutoFormFileProps) => {
  const t = useTranslations("core.global.file");
  const display = React.use(AutoFormFileDisplayContext);
  const [uploaded, setUploaded] = React.useState<AutoFormFileValue[]>([]);
  const [resolved] = resolveFormFiles(field.value, [initialFile, ...uploaded]);
  const file = resolved?.file ?? null;

  const constraints = { allowedExtensions, allowedMimeTypes, maxBytes };
  const accept = fileAcceptAttribute(constraints);
  const {
    cancel,
    errorMessage,
    pick,
    progress,
    rejected,
    reset,
    retry,
    upload,
  } = useFileUpload({
    constraints,
    onStored: stored => {
      setUploaded(current => [...current, stored]);
      field.onChange(stored.id);
    },
    onUpload,
  });

  useFormPendingUpload(upload.isPending);

  const remove = () => {
    reset();
    field.onChange(null);
  };

  const state = fileFieldState({
    hasError: errorMessage !== null,
    hasFile: !!resolved,
    isPending: upload.isPending,
  });

  const cover =
    display === "cover" && file && isImageFile(file) && !upload.isPending
      ? file
      : null;

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelClassName={cn(cover && "sr-only")}
      labelRight={labelRight}
      // A cover hides the label visually; a lone help icon would read as noise.
      tip={cover ? undefined : tip}
    >
      <FormControl>
        <div className="flex flex-col gap-2">
          {cover ? (
            <FileCover file={cover}>
              <ReplaceAction accept={accept} onPick={pick} withLabel />
              <AttachmentAction
                aria-label={t("remove_named", { name: cover.name })}
                className={coverActionClassName}
                onClick={remove}
                type="button"
                variant="outline"
              >
                <XIcon aria-hidden />
              </AttachmentAction>
            </FileCover>
          ) : resolved && !upload.isPending ? (
            <FileCard
              file={
                file ?? { id: resolved.id, name: t("stored"), size: 0, url: "" }
              }
              state={state}
            >
              <ReplaceAction accept={accept} onPick={pick} />
              <AttachmentAction
                aria-label={t("remove_named", {
                  name: file?.name ?? t("stored"),
                })}
                onClick={remove}
                type="button"
              >
                <XIcon aria-hidden />
              </AttachmentAction>
            </FileCard>
          ) : (
            <FileDropzone
              accept={accept}
              compact={display === "cover"}
              constraints={constraints}
              onCancel={cancel}
              onPick={files => pick(files[0])}
              pending={upload.isPending}
              pendingFile={upload.variables}
              progress={progress}
              promptLabel={<FilePickerPrompt />}
              state={state}
            />
          )}

          <FileLibrary
            {...constraints}
            library={library}
            onPick={([selected]) => {
              if (!selected) return;
              reset();
              setUploaded(current => [...current, selected]);
              field.onChange(selected.id);
            }}
            remaining={upload.isPending ? 0 : 1}
          />
          <AlertReveal>
            {errorMessage !== null && (
              <FileError
                action={
                  rejected === null && upload.isError ? (
                    <Button
                      onClick={retry}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <ArrowCounterClockwiseIcon aria-hidden />
                      {t("retry")}
                    </Button>
                  ) : null
                }
              >
                {errorMessage}
              </FileError>
            )}
          </AlertReveal>
        </div>
      </FormControl>
    </AutoFormFieldFrame>
  );
};

const coverActionClassName = "bg-background/90 backdrop-blur";

const FileCover = ({
  children,
  file,
}: {
  children: React.ReactNode;
  file: AutoFormFileValue;
}) => (
  <div
    className="bg-muted relative overflow-hidden rounded-xl ring-1 ring-black/8 dark:ring-white/10"
    data-slot="file-cover"
  >
    <img
      alt=""
      className="aspect-2/1 w-full object-cover"
      decoding="async"
      height={file.height}
      src={file.url}
      width={file.width}
    />
    <div className="absolute end-3 top-3 flex gap-1.5">{children}</div>
  </div>
);

const ReplaceAction = ({
  accept,
  onPick,
  withLabel = false,
}: {
  accept?: string;
  onPick: (file: File | undefined) => void;
  withLabel?: boolean;
}) => {
  const t = useTranslations("core.global.file");
  const inputRef = React.useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        accept={accept}
        className="hidden"
        onChange={event => {
          onPick(event.target.files?.[0]);
          event.target.value = "";
        }}
        ref={inputRef}
        tabIndex={-1}
        type="file"
      />
      {withLabel ? (
        <Button
          className={coverActionClassName}
          onClick={() => inputRef.current?.click()}
          size="xs"
          type="button"
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden />
          {t("replace")}
        </Button>
      ) : (
        <AttachmentAction
          aria-label={t("replace")}
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          <ArrowCounterClockwiseIcon aria-hidden />
        </AttachmentAction>
      )}
    </>
  );
};

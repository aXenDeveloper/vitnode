import { CheckIcon, WarningIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useMutation } from "@tanstack/react-query";
import {
  fileAcceptAttribute,
  fileFormatLabels,
  validateFile,
} from "@vitnode/api/lib/file-constraints";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { FormControl, useFormPendingUpload } from "@/components/ui/form";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { ItemAutoFormComponentProps } from "../auto-form";
import type { FileGalleryRow } from "./file-gallery";
import type { AutoFormFileValue } from "./file-shared";
import type { FileUploadOptions, FileUploadQueue } from "./file-upload-queue";

import { AutoFormFieldFrame } from "../common/field-frame";
import { FileGallery } from "./file-gallery";
import { FileLibrary, type AutoFormLibraryOptions } from "./file-library";
import { planFileGallery, removeFileId } from "./file-order";
import {
  FileCardFailed,
  FileDropzone,
  FilePickerPrompt,
  resolveFormFiles,
  useUploadFailureMessage,
} from "./file-shared";
import {
  createFileUploadQueue,
  EMPTY_FILE_UPLOAD_QUEUE_STATE,
} from "./file-upload-queue";

export interface AutoFormFilesProps extends ItemAutoFormComponentProps {
  allowedExtensions?: readonly string[];
  allowedMimeTypes?: readonly string[];
  /** The stored files the field's initial ids point at, so they can be shown. */
  files?: AutoFormFileValue[];
  label?: React.ReactNode;
  /** Choose compatible existing files without uploading another copy. Pass false to opt out. */
  library?: AutoFormLibraryOptions | false;
  /** The largest accepted file, in bytes. */
  maxBytes: number;
  maxItems: number;
  /** Defaults to `0`. */
  minItems?: number;
  /** Uploads one picked file and resolves with the stored file. Up to six run at once. */
  onUpload: (
    file: File,
    options: FileUploadOptions,
  ) => Promise<AutoFormFileValue>;
  /** Lets the user reorder the files; the order is kept in the value. Defaults to `true`. */
  ordered?: boolean;
}

/**
 * A multi-file upload for an `AutoForm` field that stores an array of file
 * ids. Picked files upload right away through `onUpload`.
 */
export const AutoFormFiles = ({
  allowedExtensions,
  allowedMimeTypes,
  description,
  field,
  files: initialFiles,
  label,
  labelRight,
  library,
  maxBytes,
  maxItems,
  minItems = 0,
  onUpload,
  ordered = true,
  otherProps: { isOptional },
  tip,
}: AutoFormFilesProps) => {
  const t = useTranslations("core.global.file");
  const failureMessage = useUploadFailureMessage();
  const [queued, setQueued] = React.useState(EMPTY_FILE_UPLOAD_QUEUE_STATE);
  const [rejections, setRejections] = React.useState<
    { message: string; name: string }[]
  >([]);
  const [uploaded, setUploaded] = React.useState<AutoFormFileValue[]>([]);

  const constraints = { allowedExtensions, allowedMimeTypes, maxBytes };
  const formats = fileFormatLabels(constraints);
  const accept = fileAcceptAttribute(constraints);

  const resolved = resolveFormFiles(field.value, [
    ...(initialFiles ?? []),
    ...uploaded,
  ]);
  const ids = resolved.map(entry => entry.id);

  const idsRef = React.useRef<number[]>([]);
  React.useEffect(() => {
    idsRef.current = ids;
  });

  const commit = (next: readonly number[]) => {
    idsRef.current = [...next];
    field.onChange([...next]);
  };

  const upload = useMutation({
    mutationFn: async ({
      file,
      options,
    }: {
      file: File;
      options: FileUploadOptions;
    }) => await onUpload(file, options),
    retry: false,
  });

  const settle = ({ stored }: { stored?: AutoFormFileValue }) => {
    if (stored) setUploaded(current => [...current, stored]);
  };

  const latestRef = React.useRef({ commit, settle, upload });
  React.useEffect(() => {
    latestRef.current = { commit, settle, upload };
  });

  const queueRef = React.useRef<FileUploadQueue | null>(null);
  const getQueue = () =>
    (queueRef.current ??= createFileUploadQueue({
      ids: () => idsRef.current,
      onChange: next => {
        latestRef.current.commit(next);
      },
      onSettled: result => {
        latestRef.current.settle(result);
      },
      onStateChange: setQueued,
      upload: async (file, options) =>
        await latestRef.current.upload.mutateAsync({ file, options }),
    }));

  const pending = queued.pending;
  useFormPendingUpload(pending.length > 0);
  const remaining = maxItems - ids.length - pending.length;

  const pick = (chosen: File[]) => {
    setRejections([]);

    const accepted: File[] = [];
    const refused = new Map<string, { message: string; name: string }>();

    for (const file of chosen) {
      const reject = (message: string) => {
        refused.set(`${file.name}:${message}`, { name: file.name, message });
      };
      if (accepted.length >= remaining) {
        reject(t("errors.too_many", { max: maxItems, name: file.name }));
        continue;
      }

      const rejection = validateFile(constraints, {
        mimeType: file.type,
        name: file.name,
        size: file.size,
      });
      if (!rejection) {
        accepted.push(file);
        continue;
      }

      reject(
        rejection.reason === "size"
          ? t("errors.too_large", {
              max: formatBytes(maxBytes),
              size: rejection.value,
            })
          : t("errors.wrong_format", {
              formats: formats.join(", "),
              value: rejection.value,
            }),
      );
    }

    if (refused.size > 0) setRejections([...refused.values()]);

    getQueue().enqueue(accepted);
  };

  const descriptors = new Map(resolved.map(entry => [entry.id, entry.file]));

  const restore = (id: number, index: number) => {
    const current = idsRef.current;
    if (
      current.includes(id) ||
      current.length + getQueue().state.pending.length >= maxItems
    )
      return;

    commit([...current.slice(0, index), id, ...current.slice(index)]);
  };

  const remove = (id: number) => {
    setRejections([]);
    const index = ids.indexOf(id);
    const name = descriptors.get(id)?.name ?? t("stored");
    commit(removeFileId(ids, id));

    toast(t("removed"), {
      action: {
        label: t("undo"),
        onClick: () => {
          restore(id, index);
        },
      },
      description: t("removed_desc", { name }),
    });
  };
  const pendingByOrder = new Map(pending.map(entry => [entry.order, entry]));
  const rows = planFileGallery({
    anchorId: queued.anchorId,
    ids,
    pending,
    placed: queued.placed,
  }).flatMap<FileGalleryRow>(token => {
    if (token.kind === "file") {
      return [
        { file: descriptors.get(token.id) ?? null, id: token.id, kind: "file" },
      ];
    }

    const entry = pendingByOrder.get(token.order);

    return entry
      ? [
          {
            kind: "pending" as const,
            name: entry.name,
            order: entry.order,
            progress: entry.progress,
            secondsLeft: entry.secondsLeft,
            size: entry.size,
          },
        ]
      : [];
  });
  const failedRows = queued.failed.map<FileGalleryRow>(entry => ({
    kind: "failed",
    message:
      failureMessage({
        attempted: entry.file,
        error: entry.error,
        formats,
        maxBytes,
      }) ?? t("errors.upload_failed"),
    name: entry.file.name,
    progress: entry.progress,
    order: entry.order,
  }));
  const galleryRows = [...rows, ...failedRows];

  const total = galleryRows.length + rejections.length;
  const hasFailures = rejections.length > 0 || failedRows.length > 0;
  const clear = () => {
    setRejections([]);
    for (const entry of queued.failed) getQueue().dismiss(entry.order);
    if (!ids.length) return;
    commit([]);
    toast(t("cleared"), {
      description: t("cleared_desc", { count: ids.length }),
      action: {
        label: t("undo"),
        onClick: () => {
          const current = idsRef.current;
          const restored = [...new Set([...ids, ...current])];
          if (restored.length + getQueue().state.pending.length <= maxItems)
            commit(restored);
        },
      },
    });
  };

  const state =
    pending.length > 0
      ? "uploading"
      : hasFailures
        ? "error"
        : ids.length > 0
          ? "done"
          : "idle";

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        <div className="flex flex-col gap-2">
          <FileDropzone
            accept={accept}
            constraints={{
              ...constraints,
              count: { max: maxItems, used: ids.length },
            }}
            disabled={remaining <= 0}
            disabledLabel={t("limit_reached")}
            footer={
              total > 0 && (
                <div className="flex min-h-8 flex-wrap items-center justify-between gap-1">
                  <span
                    className="flex items-center gap-1.5 text-xs"
                    role="status"
                  >
                    {hasFailures ? (
                      <WarningIcon
                        aria-hidden
                        className="text-warn size-4"
                        weight="duotone"
                      />
                    ) : (
                      pending.length === 0 && (
                        <CheckIcon aria-hidden className="size-4" />
                      )
                    )}
                    <span>
                      {t.rich("uploaded_count", {
                        count: ids.length,
                        total,
                        done: () => <SlidingNumber value={ids.length} />,
                        all: () => <SlidingNumber value={total} />,
                      })}
                    </span>
                  </span>
                  {pending.length === 0 && minItems === 0 && total > 1 && (
                    <Button
                      onClick={clear}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <XIcon aria-hidden />
                      {t("clear")}
                    </Button>
                  )}
                </div>
              )
            }
            multiple
            onPick={pick}
            pending={false}
            promptLabel={<FilePickerPrompt multiple />}
            state={state}
          >
            {total > 0 && (
              <div className="divide-y">
                {galleryRows.length > 0 && (
                  <FileGallery
                    canRemove={ids.length > minItems}
                    onCancel={order => {
                      getQueue().cancel(order);
                    }}
                    onDismiss={order => {
                      getQueue().dismiss(order);
                    }}
                    onRemove={remove}
                    onReorder={commit}
                    onRetry={
                      remaining > 0
                        ? order => getQueue().retry(order)
                        : undefined
                    }
                    ordered={ordered}
                    rows={galleryRows}
                  />
                )}

                {rejections.map(entry => (
                  <FileCardFailed
                    key={`${entry.name}:${entry.message}`}
                    message={entry.message}
                    name={entry.name}
                    onDismiss={() =>
                      setRejections(current =>
                        current.filter(item => item !== entry),
                      )
                    }
                  />
                ))}
              </div>
            )}
          </FileDropzone>
          <FileLibrary
            {...constraints}
            excludeIds={ids}
            library={library}
            multiple
            onPick={files => {
              const current = idsRef.current;
              const additions = files.filter(
                file => !current.includes(file.id),
              );
              if (
                current.length +
                  getQueue().state.pending.length +
                  additions.length >
                maxItems
              )
                return;
              setRejections([]);
              setUploaded(known => [...known, ...additions]);
              commit([...current, ...additions.map(file => file.id)]);
            }}
            remaining={remaining}
          />
        </div>
      </FormControl>
    </AutoFormFieldFrame>
  );
};

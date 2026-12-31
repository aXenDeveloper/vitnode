import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type FileConstraints,
  fileFormatLabels,
  validateFile,
} from "@vitnode/api/lib/file-constraints";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import React from "react";
import { useTranslations } from "use-intl";

import { invalidateFileLists } from "@/lib/file-lists";

import type { FileUploadOptions } from "./file-upload-queue";

import { useUploadFailureMessage } from "./file-shared";

/** Upload one file and commit its result to the current editor. */
export const useFileUpload = <Stored>({
  constraints,
  onStored,
  onUpload,
}: {
  constraints: FileConstraints;
  onStored: (stored: Stored) => void;
  onUpload: (file: File, options: FileUploadOptions) => Promise<Stored>;
}) => {
  const t = useTranslations("core.global.file");
  const failureMessage = useUploadFailureMessage();
  const [rejected, setRejected] = React.useState<null | string>(null);
  const [progress, setProgress] = React.useState<null | number>(null);
  const controllerRef = React.useRef<AbortController | null>(null);
  const formats = fileFormatLabels(constraints);

  // An upload can finish after the editor changes rows or edits another field.
  const commit = React.useRef(onStored);
  React.useLayoutEffect(() => {
    commit.current = onStored;
  }, [onStored]);
  React.useLayoutEffect(() => () => controllerRef.current?.abort(), []);

  const queryClient = useQueryClient();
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
      commit.current(stored);
      void invalidateFileLists(queryClient);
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

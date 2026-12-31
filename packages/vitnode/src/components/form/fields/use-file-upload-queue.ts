import { useMutation, useQueryClient } from "@tanstack/react-query";
import React from "react";

import { useFormPendingUpload } from "@/components/ui/form";
import { invalidateFileLists } from "@/lib/file-lists";

import type { AutoFormFileValue } from "./file-shared";
import type { FileUploadOptions, FileUploadQueue } from "./file-upload-queue";

import {
  createFileUploadQueue,
  EMPTY_FILE_UPLOAD_QUEUE_STATE,
} from "./file-upload-queue";

/**
 * Uploads several files at once into a field holding `ids`. Each stored file
 * is committed to the ids the field holds by then, and unmounting cancels what
 * still runs.
 */
export const useFileUploadQueue = ({
  ids,
  onChange,
  onStored,
  onUpload,
}: {
  ids: number[];
  onChange: (ids: number[]) => void;
  onStored: (stored: AutoFormFileValue) => void;
  onUpload: (
    file: File,
    options: FileUploadOptions,
  ) => Promise<AutoFormFileValue>;
}) => {
  const [queued, setQueued] = React.useState(EMPTY_FILE_UPLOAD_QUEUE_STATE);

  const idsRef = React.useRef<number[]>([]);
  React.useEffect(() => {
    idsRef.current = ids;
  });

  const commit = (next: readonly number[]) => {
    idsRef.current = [...next];
    onChange([...next]);
  };

  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: async ({
      file,
      options,
    }: {
      file: File;
      options: FileUploadOptions;
    }) => await onUpload(file, options),
    retry: false,
    onSuccess: () => {
      void invalidateFileLists(queryClient);
    },
  });

  const settle = ({ stored }: { stored?: AutoFormFileValue }) => {
    if (stored) onStored(stored);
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

  React.useEffect(
    () => () => {
      const queue = queueRef.current;
      for (const { order } of queue?.state.pending ?? []) queue?.cancel(order);
    },
    [],
  );

  useFormPendingUpload(queued.pending.length > 0);

  return {
    commit,
    /** The ids after the last commit, for handlers that run later. */
    currentIds: () => idsRef.current,
    getQueue,
    queued,
  };
};
